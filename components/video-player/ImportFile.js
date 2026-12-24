"use client";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Box, Button, ClickAwayListener, Fade, IconButton, Paper, Popper, Tooltip, Typography } from "@mui/material";
import { ArrowBack, ArrowForward, Collections, Lock, LockOpen, RestartAlt, ZoomIn, ZoomOut } from "@mui/icons-material";
import { getVehicles } from "@/utils/vehicleStore";
import { buildItemsFromEntries, fileListToEntries } from "@/utils/projectReader";

const MIN_ZOOM = 1;
const MAX_ZOOM = 5;
const ZOOM_STEP = 0.5;
const WHEEL_STEP = 0.25;

export default function ImportFile({ onVehicleSelect, storedVehicles = [], registros, imagens, registerNext, continueFromLast = false, savedFrameIndex = 0, onFrameIndexChange, onReattachFrames, itemName = '', loadVersion, onFolderComplete, fileName = '', suggestion = null, onApplySuggestion }) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [axlesAnchorEl, setAxlesAnchorEl] = useState(null);
  const [imagemUrl, setImagemUrl] = useState(null);
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [lockZoom, setLockZoom] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const urlCacheRef = useRef(new Map());
  const imgContainerRef = useRef(null);
  const reattachFramesInputRef = useRef(null);
  const [reattachError, setReattachError] = useState('');
  const dragStartRef = useRef(null);
  const zoomRef = useRef(MIN_ZOOM);
  const panRef = useRef({ x: 0, y: 0 });
  const lockZoomRef = useRef(false);

  useEffect(() => { zoomRef.current = zoom; }, [zoom]);
  useEffect(() => { panRef.current = pan; }, [pan]);
  useEffect(() => { lockZoomRef.current = lockZoom; }, [lockZoom]);

  const clampPan = useCallback((nextX, nextY, targetZoom) => {
    const el = imgContainerRef.current;
    if (!el || targetZoom <= 1) return { x: 0, y: 0 };
    const maxX = ((targetZoom - 1) * el.clientWidth) / 2;
    const maxY = ((targetZoom - 1) * el.clientHeight) / 2;
    return {
      x: Math.max(-maxX, Math.min(maxX, nextX)),
      y: Math.max(-maxY, Math.min(maxY, nextY)),
    };
  }, []);

  const applyZoom = useCallback((nextZoom, focalClientPoint = null) => {
    const clampedZoom = Math.round(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextZoom)) * 100) / 100;
    const prevZoom = zoomRef.current;
    const prevPan = panRef.current;

    if (clampedZoom <= MIN_ZOOM) {
      setZoom(MIN_ZOOM);
      setPan({ x: 0, y: 0 });
      return;
    }

    let nextPan;
    const el = imgContainerRef.current;
    if (focalClientPoint && el && prevZoom !== clampedZoom) {
      const rect = el.getBoundingClientRect();
      const offsetX = focalClientPoint.x - (rect.left + rect.width / 2);
      const offsetY = focalClientPoint.y - (rect.top + rect.height / 2);
      const ratio = clampedZoom / prevZoom;
      nextPan = clampPan(
        offsetX - (offsetX - prevPan.x) * ratio,
        offsetY - (offsetY - prevPan.y) * ratio,
        clampedZoom
      );
    } else {
      nextPan = clampPan(prevPan.x * (clampedZoom / prevZoom), prevPan.y * (clampedZoom / prevZoom), clampedZoom);
    }

    setZoom(clampedZoom);
    setPan(nextPan);
  }, [clampPan]);

  const handleZoomIn = useCallback(() => applyZoom(zoomRef.current + ZOOM_STEP), [applyZoom]);
  const handleZoomOut = useCallback(() => applyZoom(zoomRef.current - ZOOM_STEP), [applyZoom]);
  const handleZoomReset = useCallback(() => applyZoom(MIN_ZOOM), [applyZoom]);

  const raisedAxlesOptions = useMemo(() => {
    const maxRaised = suggestion?.vehicle?.eixos != null
      ? Math.min(4, Math.max(0, suggestion.vehicle.eixos - 2))
      : 4;
    return Array.from({ length: maxRaised + 1 }, (_, i) => i);
  }, [suggestion]);

  // Fecha o Popper de eixos, persiste índice atual e reseta o zoom ao trocar de registro (exceto se lockZoom estiver ativo)
  useEffect(() => {
    setAxlesAnchorEl(null);
    if (!lockZoomRef.current) {
      setZoom(MIN_ZOOM);
      setPan({ x: 0, y: 0 });
    }
    setIsDragging(false);
    dragStartRef.current = null;
    if (typeof onFrameIndexChange === 'function') {
      onFrameIndexChange(currentIndex);
    }
  }, [currentIndex, onFrameIndexChange]);

  // Zoom com a roda do mouse sobre o frame (ancorado no cursor)
  useEffect(() => {
    const el = imgContainerRef.current;
    if (!el) return;

    const handleWheel = (event) => {
      event.preventDefault();
      const delta = event.deltaY < 0 ? WHEEL_STEP : -WHEEL_STEP;
      applyZoom(zoomRef.current + delta, { x: event.clientX, y: event.clientY });
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [applyZoom, imagemUrl]);

  const handleMouseDown = (event) => {
    if (zoom <= MIN_ZOOM || event.button !== 0) return;
    event.preventDefault();
    setIsDragging(true);
    dragStartRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      originX: pan.x,
      originY: pan.y,
    };
  };

  const handleMouseMove = (event) => {
    if (!isDragging || !dragStartRef.current) return;
    const dx = event.clientX - dragStartRef.current.startX;
    const dy = event.clientY - dragStartRef.current.startY;
    setPan(clampPan(dragStartRef.current.originX + dx, dragStartRef.current.originY + dy, zoom));
  };

  const handleMouseUpOrLeave = () => {
    if (!isDragging) return;
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const handleDoubleClick = (event) => {
    if (zoom > MIN_ZOOM) {
      handleZoomReset();
    } else {
      applyZoom(2.5, { x: event.clientX, y: event.clientY });
    }
  };

  // Cria Object URLs sob demanda apenas para a janela [currentIndex - 1, currentIndex + 2]
  // e revoga URLs fora da janela para economizar memória em projetos com milhares de frames.
  useEffect(() => {
    const cache = urlCacheRef.current;
    const windowPaths = new Set();
    if (Array.isArray(registros) && registros.length > 0) {
      const start = Math.max(0, currentIndex - 1);
      const end = Math.min(registros.length - 1, currentIndex + 2);
      for (let i = start; i <= end; i++) {
        const path = registros[i]?.image_path;
        if (path) windowPaths.add(path);
      }
    }

    // Revoga URLs que saíram da janela deslizante
    for (const [path, url] of cache.entries()) {
      if (!windowPaths.has(path)) {
        if (typeof url === 'string' && url.startsWith('blob:')) {
          try { URL.revokeObjectURL(url); } catch (_) { /* noop */ }
        }
        cache.delete(path);
      }
    }

    const currentPath = registros?.[currentIndex]?.image_path;

    // Cria URLs a partir dos arquivos em memória (selecionados na pasta do serviço)
    for (const path of windowPaths) {
      if (cache.has(path)) continue;
      const entry = imagens?.[path];
      if (typeof entry === 'string') {
        cache.set(path, entry);
      } else if (entry instanceof Blob) {
        cache.set(path, URL.createObjectURL(entry));
      }
    }

    setImagemUrl(currentPath && cache.has(currentPath) ? cache.get(currentPath) : null);
  }, [currentIndex, registros, imagens]);

  // Limpa todo o cache ao trocar o mapa de imagens ou desmontar
  useEffect(() => {
    const cache = urlCacheRef.current;
    return () => {
      for (const [, url] of cache.entries()) {
        if (typeof url === 'string' && url.startsWith('blob:')) {
          try { URL.revokeObjectURL(url); } catch (_) { /* noop */ }
        }
      }
      cache.clear();
    };
  }, [imagens]);

  const handleSuggestionClick = (event) => {
    if (!suggestion) return;
    if (suggestion.considerAxes) {
      setAxlesAnchorEl(axlesAnchorEl ? null : event.currentTarget);
      return;
    }
    onApplySuggestion?.(0);
  };

  const handleSelectAxles = (qty) => {
    setAxlesAnchorEl(null);
    onApplySuggestion?.(qty);
  };

  useEffect(() => {
    if (!registros || registros.length === 0) return;
    let targetIndex = 0;
    if (continueFromLast) {
      // Lê direto do vehicleStore (síncrono) para funcionar já no primeiro render após "Manter Contagem"
      const allVehicles = getVehicles();
      const folderVehicles = allVehicles.filter(v => !v.fileName || !fileName || v.fileName === fileName);
      const lastClassified = [...folderVehicles].reverse().find(
        v => v.sequenceId != null || (v.trackId != null && v.trackId !== '')
      );

      if (lastClassified) {
        let foundIndex = -1;
        if (lastClassified.sequenceId != null) {
          foundIndex = registros.findIndex(
            r => r.sequence_id != null && String(r.sequence_id) === String(lastClassified.sequenceId)
          );
        }
        if (foundIndex === -1 && lastClassified.trackId != null && lastClassified.trackId !== '') {
          foundIndex = registros.findIndex(
            r => String(r.track_id) === String(lastClassified.trackId)
          );
        }
        if (foundIndex !== -1) {
          targetIndex = Math.min(foundIndex + 1, registros.length - 1);
        }
      }
      if (savedFrameIndex > targetIndex) {
        targetIndex = Math.min(savedFrameIndex, registros.length - 1);
      }
    }
    setCurrentIndex(targetIndex);
    if (typeof onVehicleSelect === 'function') onVehicleSelect(registros[targetIndex]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadVersion, continueFromLast]);


  // Índice O(1) de frames já classificados nesta etapa (evita varrer milhares de veículos a cada render)
  const classifiedIndex = useMemo(() => {
    const seqIds = new Set();
    const trackIds = new Set();
    for (let i = 0; i < storedVehicles.length; i++) {
      const v = storedVehicles[i];
      if (v.sequenceId != null && v.fileName === fileName) {
        seqIds.add(String(v.sequenceId));
      } else if (v.sequenceId == null && v.trackId) {
        trackIds.add(String(v.trackId));
      }
    }
    return { seqIds, trackIds };
  }, [storedVehicles, fileName]);

  const getStatus = (registro) => {
    if (!registro) return "Pendente";
    if (registro.sequence_id != null && classifiedIndex.seqIds.has(String(registro.sequence_id))) {
      return "Completo";
    }
    if (registro.track_id != null && classifiedIndex.trackIds.has(String(registro.track_id))) {
      return "Completo";
    }
    return "Pendente";
  };

  const handleNext = useCallback(() => {
    if (registros && currentIndex + 1 < registros.length) {
      const nextIndex = currentIndex + 1;
      setCurrentIndex(nextIndex);
      if (typeof onVehicleSelect === 'function') {
        onVehicleSelect(registros[nextIndex]);
      }
    }
  }, [registros, onVehicleSelect, currentIndex]);

  // Used by auto-advance after classification — calls onFolderComplete when at the last frame
  const handleAutoAdvance = useCallback(() => {
    if (registros && currentIndex + 1 < registros.length) {
      const nextIndex = currentIndex + 1;
      setCurrentIndex(nextIndex);
      if (typeof onVehicleSelect === 'function') onVehicleSelect(registros[nextIndex]);
    } else if (typeof onFolderComplete === 'function') {
      onFolderComplete();
    }
  }, [registros, onVehicleSelect, currentIndex, onFolderComplete]);

  useEffect(() => {
    if (typeof registerNext === 'function') {
      registerNext(handleAutoAdvance);
      return () => registerNext(null);
    }
  }, [registerNext, handleAutoAdvance]);

  const handlePrev = useCallback(() => {
    if (currentIndex - 1 >= 0) {
      const nextIndex = currentIndex - 1;
      setCurrentIndex(nextIndex);
      if (registros && registros[nextIndex] && typeof onVehicleSelect === 'function') {
        onVehicleSelect(registros[nextIndex]);
      }
    }
  }, [registros, onVehicleSelect, currentIndex]);

  // Keyboard navigation & zoom shortcuts (+, -, 0)
  useEffect(() => {
    const handleKeyDown = (event) => {
      const activeEl = document.activeElement;
      const isTyping = activeEl && (
        activeEl.tagName === 'INPUT' ||
        activeEl.tagName === 'TEXTAREA' ||
        activeEl.isContentEditable
      );
      if (isTyping) return;

      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        if (currentIndex > 0) {
          handlePrev();
        }
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        if (registros && currentIndex < registros.length - 1) {
          handleNext();
        }
      } else if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        handleZoomIn();
      } else if (event.key === '-') {
        event.preventDefault();
        handleZoomOut();
      } else if (event.key === '0') {
        event.preventDefault();
        handleZoomReset();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [currentIndex, handleNext, handlePrev, handleZoomIn, handleZoomOut, handleZoomReset, registros]);

  const registroAtual = registros[currentIndex];
  const hasLoadedImages = Boolean(imagens && Object.keys(imagens).length > 0);

  const handleReattachFramesSelected = async (event) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    setReattachError('');
    try {
      const { items } = await buildItemsFromEntries(fileListToEntries(files));
      const frameItems = items.filter((it) => it.type === 'frames');
      const matched =
        frameItems.find((it) => it.name === itemName) ||
        frameItems.find((it) => registroAtual?.image_path && Boolean(it.images?.[registroAtual.image_path])) ||
        (frameItems.length === 1 ? frameItems[0] : null);
      if (matched && Object.keys(matched.images || {}).length > 0 && typeof onReattachFrames === 'function') {
        onReattachFrames(itemName, matched.images);
      } else {
        setReattachError('Nenhuma pasta de frames compatível foi encontrada na seleção.');
      }
    } catch (err) {
      setReattachError(err?.message || 'Erro ao ler a pasta de frames selecionada.');
    } finally {
      if (reattachFramesInputRef.current) reattachFramesInputRef.current.value = '';
    }
  };

  return (
    <Box>
      {registroAtual && (
        <>
          {/* 📸 Exibe a imagem correspondente com suporte a zoom e pan */}
          {imagemUrl ? (
            <Box>
              <Box
                ref={imgContainerRef}
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUpOrLeave}
                onMouseLeave={handleMouseUpOrLeave}
                onDoubleClick={handleDoubleClick}
                sx={{
                  position: 'relative',
                  overflow: 'hidden',
                  borderRadius: 1,
                  userSelect: 'none',
                  cursor: zoom > MIN_ZOOM ? (isDragging ? 'grabbing' : 'grab') : 'zoom-in',
                  lineHeight: 0,
                }}
              >
                <img
                  src={imagemUrl}
                  alt={registroAtual.predicted_class || 'Frame'}
                  draggable={false}
                  style={{
                    width: '100%',
                    display: 'block',
                    transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                    transformOrigin: 'center center',
                    transition: isDragging ? 'none' : 'transform 0.12s ease-out',
                  }}
                />

                {/* Controles flutuantes de zoom */}
                <Box
                  onMouseDown={(e) => e.stopPropagation()}
                  onDoubleClick={(e) => e.stopPropagation()}
                  sx={{
                    position: 'absolute',
                    top: 8,
                    right: 8,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 0.25,
                    px: 0.75,
                    py: 0.25,
                    borderRadius: 5,
                    backgroundColor: 'rgba(0, 0, 0, 0.65)',
                    backdropFilter: 'blur(4px)',
                    color: '#fff',
                    zIndex: 2,
                  }}
                >
                  <Tooltip title={lockZoom ? "Zoom fixado para próximas imagens (clique para destravar)" : "Manter zoom para próximas imagens"} arrow>
                    <IconButton
                      size="small"
                      onClick={() => setLockZoom(prev => !prev)}
                      aria-label={lockZoom ? "destravar zoom" : "fixar zoom"}
                      sx={{ color: lockZoom ? '#4ade80' : 'rgba(255,255,255,0.75)' }}
                    >
                      {lockZoom ? <Lock fontSize="small" /> : <LockOpen fontSize="small" />}
                    </IconButton>
                  </Tooltip>
                  {zoom > MIN_ZOOM && (
                    <Tooltip title="Resetar zoom (0)" arrow>
                      <IconButton
                        size="small"
                        onClick={handleZoomReset}
                        aria-label="resetar zoom"
                        sx={{ color: '#fff' }}
                      >
                        <RestartAlt fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  )}
                  <Tooltip title="Diminuir zoom (-)" arrow>
                    <span>
                      <IconButton
                        size="small"
                        onClick={handleZoomOut}
                        disabled={zoom <= MIN_ZOOM}
                        aria-label="diminuir zoom"
                        sx={{ color: '#fff', '&.Mui-disabled': { color: 'rgba(255,255,255,0.35)' } }}
                      >
                        <ZoomOut fontSize="small" />
                      </IconButton>
                    </span>
                  </Tooltip>
                  <Typography
                    variant="caption"
                    sx={{ minWidth: 40, textAlign: 'center', fontWeight: 600, color: '#fff', userSelect: 'none' }}
                  >
                    {Math.round(zoom * 100)}%
                  </Typography>
                  <Tooltip title="Aumentar zoom (+)" arrow>
                    <span>
                      <IconButton
                        size="small"
                        onClick={handleZoomIn}
                        disabled={zoom >= MAX_ZOOM}
                        aria-label="aumentar zoom"
                        sx={{ color: '#fff', '&.Mui-disabled': { color: 'rgba(255,255,255,0.35)' } }}
                      >
                        <ZoomIn fontSize="small" />
                      </IconButton>
                    </span>
                  </Tooltip>
                </Box>
              </Box>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 0.5 }}>
                <div>Registro {currentIndex + 1} de {registros.length}</div>
                <div>{registroAtual.image_path}</div>
              </Box>
            </Box>
          ) : !hasLoadedImages ? (
            <Box
              sx={{
                mb: 2,
                p: 4,
                border: '2px dashed',
                borderColor: 'divider',
                borderRadius: 2,
                textAlign: 'center',
              }}
            >
              <Typography variant="body1" fontWeight={600} sx={{ mb: 1 }}>
                Imagens desta etapa não foram reenviadas ({fileName || itemName})
              </Typography>
              <Typography variant="body2" color="textSecondary" sx={{ mb: 2 }}>
                Seus registros salvos estão preservados no cache. Se quiser visualizar os frames novamente, selecione a pasta abaixo.
              </Typography>
              {reattachError && (
                <Typography variant="caption" color="error" sx={{ display: 'block', mb: 1.5 }}>
                  {reattachError}
                </Typography>
              )}
              <input
                ref={reattachFramesInputRef}
                type="file"
                webkitdirectory=""
                multiple
                style={{ display: 'none' }}
                onChange={handleReattachFramesSelected}
              />
              <Button
                variant="contained"
                color="primary"
                startIcon={<Collections />}
                onClick={() => reattachFramesInputRef.current?.click()}
              >
                Selecionar Pasta de Frames
              </Button>
            </Box>
          ) : null}

          {/* 🧾 Informações do registro
          <pre className="bg-gray-100 p-2 rounded text-sm">
            {JSON.stringify(registroAtual, null, 2)}
          </pre> */}
          <Box sx={{ display: 'flex', justifyContent: 'space-between', py: 1 }}>
            <div><strong>Id:</strong> {registroAtual.sequence_id ?? registroAtual.track_id}</div>
            <div><strong>Horario:</strong> {registroAtual.time}</div>
            <div><strong>Status:</strong> {(() => { const s = getStatus(registroAtual); return <span style={{ color: s === "Completo" ? "#22C55E" : "#EF4444" }}>{s}</span>; })()}</div>
          </Box>

          {/* ⏮️ ⏭️ Navegação + 🤖 Sugestão da IA (alinhada à direita, abaixo de Status) */}
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: 2 }}>
            <Box />
            <div className="gno-flex gno-justify-center gno-gap-16">
              <Button variant="contained" color="primary" onClick={handlePrev} startIcon={<ArrowBack />} disabled={currentIndex === 0}>Anterior</Button>
              <Button variant="contained" color="primary" onClick={handleNext} endIcon={<ArrowForward />} disabled={currentIndex === registros.length - 1}>Proximo</Button>
            </div>
            <Box sx={{ justifySelf: 'end' }}>
              {suggestion && (
                <ClickAwayListener onClickAway={() => setAxlesAnchorEl(null)}>
                  <Box>
                    <Tooltip title={axlesAnchorEl ? '' : `Sugestão da IA: ${suggestion.vehicle.description} (${suggestion.label})`} arrow>
                      <Button
                        variant={axlesAnchorEl ? 'contained' : 'outlined'}
                        color={suggestion.direction === 'right' ? 'error' : 'success'}
                        onClick={handleSuggestionClick}
                        startIcon={suggestion.direction === 'left' ? <ArrowBack /> : null}
                        endIcon={suggestion.direction === 'right' ? <ArrowForward /> : null}
                        sx={{ fontWeight: 'bold', whiteSpace: 'nowrap', borderWidth: 2, '&:hover': { borderWidth: 2 } }}
                      >
                        {suggestion.vehicle.exportName}
                      </Button>
                    </Tooltip>
                    <Popper open={Boolean(axlesAnchorEl)} anchorEl={axlesAnchorEl} placement="top-end" transition sx={{ zIndex: 1300 }}>
                      {({ TransitionProps }) => (
                        <Fade {...TransitionProps} timeout={150}>
                          <Paper elevation={6} sx={{ p: 1.5, mb: 1 }} onKeyDown={(e) => { if (e.key === 'Escape') setAxlesAnchorEl(null); }}>
                            <Typography variant="subtitle2" sx={{ mb: 1 }}>
                              Eixos erguidos — {suggestion.vehicle.description}
                            </Typography>
                            <Box sx={{ display: 'flex', gap: 1 }}>
                              {raisedAxlesOptions.map((qty) => (
                                <Button
                                  key={qty}
                                  variant="contained"
                                  color={suggestion.direction === 'right' ? 'error' : 'success'}
                                  onClick={() => handleSelectAxles(qty)}
                                  sx={{ minWidth: 40 }}
                                >
                                  {qty}
                                </Button>
                              ))}
                            </Box>
                          </Paper>
                        </Fade>
                      )}
                    </Popper>
                  </Box>
                </ClickAwayListener>
              )}
            </Box>
          </Box>
        </>
      )}
      {!registroAtual && (
        <Box sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: '100%',
          minHeight: { xs: 300, sm: 400, md: 500 },
          border: '2px dashed #ccc',
          borderRadius: 2,
          bgcolor: 'background.paper',
        }}>
          <Typography variant="h6" color="textSecondary">
            Selecione um arquivo para começar
          </Typography>
        </Box>
      )}
    </Box>
  );
}
