'use client';
import { ArrowBack, Fullscreen, PlayArrow } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Card,
  CircularProgress,
  Dialog,
  IconButton,
  Stack,
  TextField,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import { useEffect, useState } from 'react';
import FullScreenSpinner from '../utility/FullScreenSpinner';

/** Extrai o primeiro frame de um vídeo como Blob JPEG (sem exibir player). */
function extractFirstVideoFrame(file) {
  return new Promise((resolve, reject) => {
    const src = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';

    const cleanup = () => {
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(src);
    };

    video.addEventListener('error', () => {
      cleanup();
      reject(new Error('Não foi possível ler o vídeo.'));
    });
    video.addEventListener('loadeddata', () => {
      // Pequeno seek garante que o primeiro frame seja decodificado em todos os navegadores.
      video.currentTime = 0.001;
    });
    video.addEventListener('seeked', () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => {
          cleanup();
          if (blob) resolve(blob);
          else reject(new Error('Falha ao gerar a imagem do vídeo.'));
        }, 'image/jpeg', 0.92);
      } catch (err) {
        cleanup();
        reject(err);
      }
    }, { once: true });

    video.src = src;
  });
}

/** Mostra apenas o primeiro frame do item (vídeo ou pasta de frames) como imagem estática. */
function FirstFramePreview({ item, isDark }) {
  const [url, setUrl] = useState(null);
  const [status, setStatus] = useState('loading'); // 'loading' | 'ready' | 'empty'
  const [zoomOpen, setZoomOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let objectUrl = null;

    (async () => {
      setStatus('loading');
      let blob = null;
      try {
        if (item?.type === 'video' && item.videoFile) {
          blob = await extractFirstVideoFrame(item.videoFile);
        } else if (item?.type === 'frames') {
          const firstPath =
            item.records.map((r) => r.image_path).find((p) => p && item.images[p]) ||
            Object.keys(item.images).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))[0];
          blob = firstPath ? item.images[firstPath] : null;
        }
      } catch (err) {
        console.warn('Falha ao gerar preview:', err);
      }
      if (cancelled) return;
      if (!blob) {
        setStatus('empty');
        return;
      }
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
      setStatus('ready');
    })();

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [item]);

  const frameBg = isDark ? '#000' : '#111';

  if (status !== 'ready') {
    return (
      <Box sx={{ aspectRatio: '16 / 9', display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: frameBg }}>
        {status === 'loading' ? (
          <CircularProgress size={32} sx={{ color: '#bbb' }} />
        ) : (
          <Typography variant="body2" sx={{ color: '#bbb' }}>
            Sem imagem disponível.
          </Typography>
        )}
      </Box>
    );
  }

  return (
    <Box sx={{ position: 'relative', bgcolor: frameBg, overflow: 'hidden' }}>
      <Box
        component="img"
        src={url}
        alt="Primeiro frame"
        onClick={() => setZoomOpen(true)}
        sx={{ width: '100%', maxHeight: '75vh', objectFit: 'contain', display: 'block', cursor: 'zoom-in' }}
      />
      <Tooltip title="Ampliar" arrow>
        <IconButton
          onClick={() => setZoomOpen(true)}
          sx={{ position: 'absolute', top: 8, right: 8, bgcolor: 'rgba(0,0,0,0.55)', color: '#fff', '&:hover': { bgcolor: 'rgba(0,0,0,0.75)' } }}
          size="small"
        >
          <Fullscreen fontSize="small" />
        </IconButton>
      </Tooltip>

      <Dialog fullScreen open={zoomOpen} onClose={() => setZoomOpen(false)} PaperProps={{ sx: { bgcolor: '#000' } }}>
        <Box
          onClick={() => setZoomOpen(false)}
          sx={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'zoom-out' }}
        >
          <Box component="img" src={url} alt="" sx={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
        </Box>
      </Dialog>
    </Box>
  );
}

export default function ServiceSetup({ items, onBack, onStart }) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  const [serviceTitle, setServiceTitle] = useState('');
  const [leftDirection, setLeftDirection] = useState('');
  const [rightDirection, setRightDirection] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const previewItem = items[0];
  const headingColor = isDark ? '#fff' : '#22423A';

  const canStart =
    serviceTitle.trim().length > 0 &&
    leftDirection.trim().length > 0 &&
    rightDirection.trim().length > 0;

  const handleStart = () => {
    if (!canStart) return;
    setErrorMessage('');
    setLoading(true);
    setTimeout(async () => {
      try {
        await onStart({
          serviceTitle: serviceTitle.trim(),
          leftDirection: leftDirection.trim(),
          rightDirection: rightDirection.trim(),
        });
      } catch (err) {
        setErrorMessage(err?.message || 'Erro ao iniciar projeto.');
        setLoading(false);
      }
    }, 80);
  };

  return (
    <Box sx={{ minHeight: 'calc(100vh - 64px)', p: { xs: 2, md: 3 }, background: isDark ? '#121212' : '#f5f5f5' }}>
      <Box sx={{ maxWidth: 1400, mx: 'auto' }}>
        <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 2 }}>
          <Button startIcon={<ArrowBack />} onClick={onBack} sx={{ textTransform: 'none' }}>
            Voltar
          </Button>
          <Box sx={{ flex: 1 }} />
          <Typography variant="overline" color="textSecondary">
            Passo 2 de 2
          </Typography>
        </Stack>

        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1fr) 360px' }, gap: 2.5, alignItems: 'start' }}>
          {/* Preview */}
          <Card elevation={2} sx={{ p: 0, borderRadius: 3, overflow: 'hidden', lineHeight: 0, background: isDark ? '#1e1e1e' : '#fff' }}>
            <FirstFramePreview item={previewItem} isDark={isDark} />
          </Card>

          {/* Dados do serviço */}
          <Card elevation={2} sx={{ p: 2.5, borderRadius: 3, background: isDark ? '#1e1e1e' : '#fff', position: { md: 'sticky' }, top: { md: 88 } }}>
            <Typography variant="h6" fontWeight="bold" sx={{ color: headingColor }}>
              Dados do Serviço
            </Typography>
            <Typography variant="body2" color="textSecondary" sx={{ mb: 2.5 }}>
              Use a imagem ao lado para conferir o que está escrito na gravação.
            </Typography>

            {errorMessage && (
              <Alert severity="error" onClose={() => setErrorMessage('')} sx={{ mb: 2 }}>
                {errorMessage}
              </Alert>
            )}

            <Stack spacing={2}>
              <TextField
                label="Título do Serviço"
                placeholder="Ex.: BR-116 P03"
                value={serviceTitle}
                onChange={(e) => setServiceTitle(e.target.value)}
                size="small"
                fullWidth
                required
                autoFocus
              />
              <TextField
                label="Direção Esquerda"
                placeholder="Ex.: Porto Alegre"
                value={leftDirection}
                onChange={(e) => setLeftDirection(e.target.value)}
                size="small"
                fullWidth
                required
              />
              <TextField
                label="Direção Direita"
                placeholder="Ex.: Rio Grande"
                value={rightDirection}
                onChange={(e) => setRightDirection(e.target.value)}
                size="small"
                fullWidth
                required
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleStart();
                }}
              />
              <Button
                variant="contained"
                size="large"
                startIcon={<PlayArrow />}
                disabled={!canStart}
                onClick={handleStart}
                sx={{ borderRadius: 2, py: 1.4, fontWeight: 'bold', textTransform: 'none', fontSize: '0.95rem' }}
              >
                Iniciar Contagem
              </Button>
            </Stack>
          </Card>
        </Box>
      </Box>

      <FullScreenSpinner open={loading} />
    </Box>
  );
}
