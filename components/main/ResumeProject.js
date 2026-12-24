'use client';
import { AddCircleOutline, CheckCircle, Collections, DoneAll, ErrorOutline, Movie, PlayArrow } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Divider,
  Stack,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import { useMemo, useRef, useState } from 'react';
import { buildItemsFromEntries, fileListToEntries } from '@/utils/projectReader';
import { getVehicles } from '@/utils/vehicleStore';
import { collectUnclassifiedFrames, exportAsZip } from '@/utils/exportUtils';
import FullScreenSpinner from '../utility/FullScreenSpinner';

// Controla se a opção "Pular" por etapa aparece na tela de retomada (desativada temporariamente)
const ALLOW_SKIP_ITEMS = false;

/** Calcula quantos veículos já foram contados em cada etapa. */
function computeFolderCounts(folders) {
  const vehicles = getVehicles();
  const byKey = new Map();

  for (let i = 0; i < vehicles.length; i++) {
    const key = vehicles[i].fileName || '';
    byKey.set(key, (byKey.get(key) || 0) + 1);
  }

  const counts = {};
  for (const f of folders) {
    const displayKey = f.displayName || f.name;
    const c1 = byKey.get(displayKey) || 0;
    const c2 = displayKey !== f.name ? (byKey.get(f.name) || 0) : 0;
    counts[f.name] = c1 + c2;
  }

  return counts;
}

/**
 * Retomada de um serviço em andamento: vídeos/frames não ficam salvos no navegador,
 * então o usuário seleciona os vídeos e/ou pastas de frames que deseja continuar
 * contando, podendo pular etapas que não precisa reenviar.
 */
export default function ResumeProject({ project, activeItemIndex = 0, onRelink, onStartNewService }) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const videoInputRef = useRef(null);
  const framesInputRef = useRef(null);

  const folders = useMemo(() => project?.folders ?? [], [project?.folders]);
  const folderCounts = useMemo(() => computeFolderCounts(folders), [folders]);

  const [foundByName, setFoundByName] = useState({});
  const [skippedByName, setSkippedByName] = useState({});
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [newServiceOpen, setNewServiceOpen] = useState(false);
  const [vehicleCount, setVehicleCount] = useState(0);

  const toggleSkip = (name) => {
    setSkippedByName((prev) => {
      const next = { ...prev };
      if (next[name]) {
        delete next[name];
      } else {
        next[name] = true;
      }
      return next;
    });
  };

  const openNewServiceDialog = () => {
    setVehicleCount(getVehicles().length);
    setNewServiceOpen(true);
  };

  const startNewService = async () => {
    setLoading(true);
    try {
      const vehicles = getVehicles();
      if (vehicles.length > 0) {
        await exportAsZip(vehicles, project?.serviceTitle || 'sem_titulo', collectUnclassifiedFrames(folders, vehicles), {
          left: project?.leftDirection ?? '',
          right: project?.rightDirection ?? '',
          sequence: folders.map((f) => f.displayName || f.name),
        });
      }
      await onStartNewService();
    } catch (err) {
      setErrorMessage(`Erro ao exportar: ${err?.message || err}`);
      setLoading(false);
      setNewServiceOpen(false);
    }
  };

  const requiredMissing = folders.filter((f) => !foundByName[f.name] && !skippedByName[f.name]);
  const skippedCount = folders.filter((f) => !foundByName[f.name] && skippedByName[f.name]).length;
  const hasAnyFound = folders.some((f) => Boolean(foundByName[f.name]));
  const missingVideos = requiredMissing.filter((f) => f.type === 'video').length;
  const missingFrames = requiredMissing.length - missingVideos;

  const handleSelected = (inputRef) => (event) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    const entries = fileListToEntries(files);
    setErrorMessage('');
    setLoading(true);
    setTimeout(async () => {
      try {
        const { items } = await buildItemsFromEntries(entries);
        const wanted = new Map(folders.map((f) => [f.name, f.type]));
        const matched = {};
        for (const item of items) {
          if (wanted.get(item.name) === item.type) matched[item.name] = item;
        }
        if (Object.keys(matched).length === 0) {
          setErrorMessage('Nenhum item deste serviço foi encontrado na seleção.');
        }
        setFoundByName((prev) => ({ ...prev, ...matched }));
      } catch (err) {
        setErrorMessage(err?.message || 'Erro ao ler os arquivos selecionados.');
      } finally {
        setLoading(false);
        if (inputRef.current) inputRef.current.value = '';
      }
    }, 80);
  };

  const headingColor = isDark ? '#fff' : '#22423A';
  const borderColor = isDark ? '#2c4f44' : '#d5e5df';

  return (
    <Box
      sx={{
        minHeight: 'calc(100vh - 64px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        p: 3,
        background: isDark ? '#121212' : '#f5f5f5',
      }}
    >
      <Card elevation={3} sx={{ maxWidth: 760, width: '100%', borderRadius: 3, p: { xs: 1, sm: 2 }, background: isDark ? '#1e1e1e' : '#fff' }}>
        <CardContent>
          <Typography variant="overline" color="textSecondary" align="center" sx={{ display: 'block' }}>
            Serviço em andamento
          </Typography>
          <Typography variant="h5" fontWeight="bold" align="center" sx={{ color: headingColor }}>
            {project?.serviceTitle || 'Continuar serviço'}
          </Typography>
          <Typography variant="body2" color="textSecondary" align="center" sx={{ mt: 1, mb: 3 }}>
            Sua contagem e o ponto onde parou estão salvos no navegador. Selecione apenas os vídeos
            e pastas de frames que ainda faltam contar — itens já contados não precisam ser reenviados.
          </Typography>

          {errorMessage && (
            <Alert severity="warning" onClose={() => setErrorMessage('')} sx={{ mb: 2 }}>
              {errorMessage}
            </Alert>
          )}

          <input
            ref={videoInputRef}
            type="file"
            accept="video/*,.mp4,.avi,.mov,.mkv,.webm"
            multiple
            style={{ display: 'none' }}
            onChange={handleSelected(videoInputRef)}
          />
          <input
            ref={framesInputRef}
            type="file"
            webkitdirectory=""
            multiple
            style={{ display: 'none' }}
            onChange={handleSelected(framesInputRef)}
          />

          <Stack spacing={1} sx={{ mb: 3, maxHeight: 300, overflowY: 'auto' }}>
            {folders.map((f, idx) => {
              const ok = Boolean(foundByName[f.name]);
              const skipped = ALLOW_SKIP_ITEMS && !ok && Boolean(skippedByName[f.name]);
              const count = folderCounts[f.name] || 0;
              const isCurrent = idx === activeItemIndex;

              let detailText = f.name;
              if (count > 0) {
                detailText += ` • ${count} ${count === 1 ? 'veículo' : 'veículos'}`;
              }

              return (
                <Box
                  key={f.name}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1,
                    px: 1.25,
                    py: 0.75,
                    borderRadius: 1.5,
                    border: `1px solid ${borderColor}`,
                    backgroundColor: isDark ? '#262f2c' : '#f8fbfa',
                    opacity: skipped ? 0.78 : 1,
                  }}
                >
                  {f.type === 'video' ? (
                    <Movie fontSize="small" color={skipped ? 'disabled' : 'primary'} />
                  ) : (
                    <Collections fontSize="small" color={skipped ? 'disabled' : 'primary'} />
                  )}
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                      <Typography variant="body2" fontWeight={600} noWrap>{f.displayName}</Typography>
                      {isCurrent && (
                        <Chip
                          label="Onde parou"
                          size="small"
                          color="primary"
                          variant="outlined"
                          sx={{ height: 18, fontSize: '0.68rem', fontWeight: 600 }}
                        />
                      )}
                    </Box>
                    <Typography variant="caption" color="textSecondary" noWrap sx={{ display: 'block' }}>
                      {detailText}
                    </Typography>
                  </Box>
                  {ok ? (
                    <Tooltip title="Arquivo selecionado" arrow>
                      <CheckCircle fontSize="small" color="success" />
                    </Tooltip>
                  ) : skipped ? (
                    <Tooltip title="Não será reenviado (a contagem já realizada é mantida). Clique para exigir reenvio." arrow>
                      <Chip
                        icon={<DoneAll sx={{ fontSize: 15 }} />}
                        label="Pulado"
                        size="small"
                        color="success"
                        variant="outlined"
                        onClick={() => toggleSkip(f.name)}
                        sx={{ cursor: 'pointer', fontWeight: 600 }}
                      />
                    </Tooltip>
                  ) : (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                      {ALLOW_SKIP_ITEMS && (
                        <Tooltip title="Não reenviar este arquivo (a contagem já realizada é mantida)" arrow>
                          <Button
                            size="small"
                            color="inherit"
                            onClick={() => toggleSkip(f.name)}
                            sx={{ textTransform: 'none', fontSize: '0.75rem', minWidth: 0, px: 1, color: 'text.secondary' }}
                          >
                            Pular
                          </Button>
                        </Tooltip>
                      )}
                      <ErrorOutline fontSize="small" sx={{ color: 'text.disabled' }} />
                    </Box>
                  )}
                </Box>
              );
            })}
          </Stack>

          {requiredMissing.length === 0 ? (
            <>
              <Button
                variant="contained"
                fullWidth
                size="large"
                startIcon={<PlayArrow />}
                onClick={() => onRelink(foundByName)}
                sx={{ borderRadius: 2, py: 1.4, fontWeight: 'bold', textTransform: 'none', fontSize: '0.95rem' }}
              >
                Continuar contagem
              </Button>
              {skippedCount > 0 && (
                <Typography variant="caption" color="textSecondary" align="center" sx={{ display: 'block', mt: 1 }}>
                  {skippedCount} {skippedCount === 1 ? 'etapa mantida' : 'etapas mantidas'} no cache sem reenvio — todos os dados entram normalmente na exportação final.
                </Typography>
              )}
            </>
          ) : (
            <>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                {missingVideos > 0 && (
                  <Button
                    variant="contained"
                    fullWidth
                    size="large"
                    startIcon={<Movie />}
                    onClick={() => videoInputRef.current?.click()}
                    sx={{ borderRadius: 2, py: 1.4, fontWeight: 'bold', textTransform: 'none', fontSize: '0.95rem', whiteSpace: 'nowrap' }}
                  >
                    Selecionar vídeos (faltam {missingVideos})
                  </Button>
                )}
                {missingFrames > 0 && (
                  <Button
                    variant={missingVideos > 0 ? 'outlined' : 'contained'}
                    fullWidth
                    size="large"
                    startIcon={<Collections />}
                    onClick={() => framesInputRef.current?.click()}
                    sx={{ borderRadius: 2, py: 1.4, fontWeight: 'bold', textTransform: 'none', fontSize: '0.95rem', whiteSpace: 'nowrap' }}
                  >
                    Selecionar frames (faltam {missingFrames})
                  </Button>
                )}
              </Stack>
              {(hasAnyFound || skippedCount > 0) && (
                <Button
                  fullWidth
                  onClick={() => onRelink(foundByName)}
                  sx={{ mt: 1, textTransform: 'none' }}
                >
                  Continuar mesmo assim
                </Button>
              )}
            </>
          )}

          <Divider sx={{ my: 2.5 }} />
          <Button
            fullWidth
            size="large"
            variant="outlined"
            color="primary"
            startIcon={<AddCircleOutline />}
            onClick={openNewServiceDialog}
            sx={{ borderRadius: 2, py: 1.2, fontWeight: 'bold', textTransform: 'none', fontSize: '0.95rem', borderWidth: 2, '&:hover': { borderWidth: 2 } }}
          >
            Iniciar novo serviço
          </Button>
        </CardContent>
      </Card>

      <Dialog open={newServiceOpen} onClose={() => setNewServiceOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 'bold' }}>Iniciar novo serviço?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {vehicleCount > 0
              ? `O serviço "${project?.serviceTitle}" tem ${vehicleCount} ${vehicleCount === 1 ? 'veículo contado' : 'veículos contados'}. Para iniciar um novo serviço, os dados atuais serão exportados antes de limpar a contagem do navegador.`
              : `O serviço "${project?.serviceTitle}" ainda não tem veículos contados e será descartado.`}
          </DialogContentText>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2, flexWrap: 'wrap', gap: 1 }}>
          <Button onClick={() => setNewServiceOpen(false)} sx={{ textTransform: 'none' }}>
            Cancelar
          </Button>
          {vehicleCount > 0 ? (
            <Button variant="contained" onClick={startNewService} sx={{ textTransform: 'none' }}>
              Exportar e iniciar
            </Button>
          ) : (
            <Button color="error" variant="contained" onClick={startNewService} sx={{ textTransform: 'none' }}>
              Iniciar novo serviço
            </Button>
          )}
        </DialogActions>
      </Dialog>

      <FullScreenSpinner open={loading} />
    </Box>
  );
}
