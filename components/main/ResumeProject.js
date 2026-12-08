'use client';
import { AddCircleOutline, CheckCircle, Collections, ErrorOutline, Movie, PlayArrow } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Divider,
  Stack,
  Typography,
  useTheme,
} from '@mui/material';
import { useRef, useState } from 'react';
import { buildItemsFromEntries, fileListToEntries } from '@/utils/projectReader';
import { getVehicles } from '@/utils/vehicleStore';
import { collectUnclassifiedFrames, exportAsZip } from '@/utils/exportUtils';
import FullScreenSpinner from '../utility/FullScreenSpinner';

/**
 * Retomada de um serviço em andamento: vídeos/frames não ficam salvos no navegador,
 * então o usuário seleciona os vídeos e/ou as pastas de frames de novo e os
 * arquivos são reassociados aos itens salvos pelo nome.
 */
export default function ResumeProject({ project, onRelink, onStartNewService }) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const videoInputRef = useRef(null);
  const framesInputRef = useRef(null);

  const [foundByName, setFoundByName] = useState({});
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [newServiceOpen, setNewServiceOpen] = useState(false);
  const [vehicleCount, setVehicleCount] = useState(0);

  const openNewServiceDialog = () => {
    setVehicleCount(getVehicles().length);
    setNewServiceOpen(true);
  };

  const startNewService = async (exportFirst) => {
    setLoading(true);
    try {
      if (exportFirst) {
        const vehicles = getVehicles();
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

  const folders = project?.folders ?? [];
  const missing = folders.filter((f) => !foundByName[f.name]);
  const hasAnyFound = missing.length < folders.length;
  const missingVideos = missing.filter((f) => f.type === 'video').length;
  const missingFrames = missing.length - missingVideos;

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
      <Card elevation={3} sx={{ maxWidth: 620, width: '100%', borderRadius: 3, p: { xs: 1, sm: 2 }, background: isDark ? '#1e1e1e' : '#fff' }}>
        <CardContent>
          <Typography variant="overline" color="textSecondary" align="center" sx={{ display: 'block' }}>
            Serviço em andamento
          </Typography>
          <Typography variant="h5" fontWeight="bold" align="center" sx={{ color: headingColor }}>
            {project?.serviceTitle || 'Continuar serviço'}
          </Typography>
          <Typography variant="body2" color="textSecondary" align="center" sx={{ mt: 1, mb: 3 }}>
            Sua contagem e o ponto onde parou estão salvos. Selecione novamente os vídeos
            e as pastas de frames abaixo para continuar.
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

          <Stack spacing={1} sx={{ mb: 3, maxHeight: 280, overflowY: 'auto' }}>
            {folders.map((f) => {
              const ok = Boolean(foundByName[f.name]);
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
                  }}
                >
                  {f.type === 'video' ? <Movie fontSize="small" color="primary" /> : <Collections fontSize="small" color="primary" />}
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography variant="body2" fontWeight={600} noWrap>{f.displayName}</Typography>
                    <Typography variant="caption" color="textSecondary" noWrap sx={{ display: 'block' }}>{f.name}</Typography>
                  </Box>
                  {ok ? (
                    <CheckCircle fontSize="small" color="success" />
                  ) : (
                    <ErrorOutline fontSize="small" sx={{ color: 'text.disabled' }} />
                  )}
                </Box>
              );
            })}
          </Stack>

          {missing.length === 0 ? (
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
                    sx={{ borderRadius: 2, py: 1.4, fontWeight: 'bold', textTransform: 'none', fontSize: '0.95rem' }}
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
                    sx={{ borderRadius: 2, py: 1.4, fontWeight: 'bold', textTransform: 'none', fontSize: '0.95rem' }}
                  >
                    Selecionar frames (faltam {missingFrames})
                  </Button>
                )}
              </Stack>
              {hasAnyFound && (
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
              ? `O serviço "${project?.serviceTitle}" tem ${vehicleCount} ${vehicleCount === 1 ? 'veículo contado' : 'veículos contados'}. Ao iniciar um novo serviço, essa contagem será apagada do navegador.`
              : `O serviço "${project?.serviceTitle}" ainda não tem veículos contados e será descartado.`}
          </DialogContentText>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2, flexWrap: 'wrap', gap: 1 }}>
          <Button onClick={() => setNewServiceOpen(false)} sx={{ textTransform: 'none' }}>
            Cancelar
          </Button>
          <Button
            color="error"
            variant={vehicleCount > 0 ? 'text' : 'contained'}
            onClick={() => startNewService(false)}
            sx={{ textTransform: 'none' }}
          >
            {vehicleCount > 0 ? 'Descartar e iniciar' : 'Iniciar novo serviço'}
          </Button>
          {vehicleCount > 0 && (
            <Button variant="contained" onClick={() => startNewService(true)} sx={{ textTransform: 'none' }}>
              Exportar e iniciar
            </Button>
          )}
        </DialogActions>
      </Dialog>

      <FullScreenSpinner open={loading} />
    </Box>
  );
}
