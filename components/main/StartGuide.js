'use client';
import {
  ArrowForward,
  Collections,
  DeleteOutline,
  Movie,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  IconButton,
  Stack,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import { useRef, useState } from 'react';
import {
  buildItemsFromEntries,
  fileListToEntries,
  mergeProjectItems,
} from '@/utils/projectReader';
import FullScreenSpinner from '../utility/FullScreenSpinner';
import ServiceSetup from './ServiceSetup';

export default function StartGuide({ onCreateProject }) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  const videoInputRef = useRef(null);
  const framesInputRef = useRef(null);

  const [step, setStep] = useState('media'); // 'media' | 'service'
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [warnings, setWarnings] = useState([]);

  // Recebe [{ file, path }] (vídeos ou pasta de frames) e mescla na lista.
  const ingestEntries = (getEntries, resetInput) => {
    setErrorMessage('');
    setWarnings([]);
    setLoading(true);
    setTimeout(async () => {
      try {
        const entries = await getEntries();
        const { items: newItems, warnings: newWarnings } = await buildItemsFromEntries(entries);
        setItems((prev) => mergeProjectItems(prev, newItems));
        setWarnings(newWarnings);
      } catch (err) {
        setErrorMessage(err?.message || 'Erro ao ler os arquivos selecionados.');
      } finally {
        setLoading(false);
        resetInput?.();
      }
    }, 80);
  };

  const handleInputChange = (inputRef) => (event) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    const entries = fileListToEntries(files);
    ingestEntries(
      () => entries,
      () => {
        if (inputRef.current) inputRef.current.value = '';
      }
    );
  };

  const handleRemoveItem = (name) => {
    setItems((prev) => prev.filter((item) => item.name !== name));
  };

  const handleStart = async (serviceData) => {
    await onCreateProject({ ...serviceData, folders: items });
  };

  if (step === 'service') {
    return (
      <ServiceSetup
        items={items}
        onBack={() => setStep('media')}
        onStart={handleStart}
      />
    );
  }

  const headingColor = isDark ? '#fff' : '#22423A';
  const borderColor = isDark ? '#2c4f44' : '#d5e5df';
  const videoCount = items.filter((i) => i.type === 'video').length;
  const framesCount = items.length - videoCount;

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
      <Card
        elevation={3}
        sx={{
          maxWidth: 680,
          width: '100%',
          borderRadius: 3,
          p: { xs: 1, sm: 2 },
          background: isDark ? '#1e1e1e' : '#ffffff',
        }}
      >
        <CardContent>
          <Typography variant="overline" color="textSecondary" align="center" sx={{ display: 'block' }}>
            Passo 1 de 2
          </Typography>
          <Typography variant="h5" fontWeight="bold" gutterBottom sx={{ color: headingColor }} align="center">
            Novo Projeto de Contagem
          </Typography>
          <Typography variant="body2" color="textSecondary" align="center" sx={{ mb: 3 }}>
            Selecione os vídeos e/ou as pastas de frames do serviço. Você pode adicionar quantos quiser;
            eles são ordenados pelo número inicial do nome (1.video, 2.video, 3.frames…).
          </Typography>

          {errorMessage && (
            <Alert severity="error" onClose={() => setErrorMessage('')} sx={{ mb: 2 }}>
              {errorMessage}
            </Alert>
          )}
          {warnings.map((w) => (
            <Alert key={w} severity="warning" sx={{ mb: 1 }}>
              {w}
            </Alert>
          ))}

          <input
            ref={videoInputRef}
            type="file"
            accept="video/*,.mp4,.avi,.mov,.mkv,.webm"
            multiple
            style={{ display: 'none' }}
            onChange={handleInputChange(videoInputRef)}
          />
          <input
            ref={framesInputRef}
            type="file"
            webkitdirectory=""
            multiple
            style={{ display: 'none' }}
            onChange={handleInputChange(framesInputRef)}
          />

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
            <Button
              variant="contained"
              fullWidth
              size="large"
              startIcon={<Movie />}
              onClick={() => videoInputRef.current?.click()}
              sx={{ borderRadius: 2, py: 1.6, fontWeight: 'bold', textTransform: 'none', fontSize: '0.95rem' }}
            >
              {videoCount > 0 ? 'Adicionar vídeos' : 'Selecionar vídeos'}
            </Button>
            <Button
              variant="outlined"
              fullWidth
              size="large"
              startIcon={<Collections />}
              onClick={() => framesInputRef.current?.click()}
              sx={{ borderRadius: 2, py: 1.6, fontWeight: 'bold', textTransform: 'none', fontSize: '0.95rem' }}
            >
              {framesCount > 0 ? 'Adicionar frames' : 'Selecionar frames'}
            </Button>
          </Stack>

          {items.length > 0 && (
            <Box
              sx={{
                border: `1px solid ${borderColor}`,
                borderRadius: 2,
                p: 1.5,
                mt: 2.5,
                backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : '#f8fbfa',
              }}
            >
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                <Typography variant="caption" color="textSecondary" sx={{ fontWeight: 600 }}>
                  Ordem do projeto — {videoCount} {videoCount === 1 ? 'vídeo' : 'vídeos'}, {framesCount}{' '}
                  {framesCount === 1 ? 'pasta de frames' : 'pastas de frames'}
                </Typography>
                <Button size="small" color="error" onClick={() => setItems([])} sx={{ textTransform: 'none' }}>
                  Limpar
                </Button>
              </Box>
              <Stack spacing={1} sx={{ maxHeight: 280, overflowY: 'auto' }}>
                {items.map((item, idx) => (
                  <Box
                    key={item.name}
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 1,
                      px: 1.25,
                      py: 0.75,
                      borderRadius: 1.5,
                      backgroundColor: isDark ? '#262f2c' : '#ffffff',
                      border: `1px solid ${borderColor}`,
                    }}
                  >
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
                      <Chip size="small" label={`${idx + 1}º`} color="primary" sx={{ fontWeight: 'bold', height: 22 }} />
                      {item.type === 'video' ? (
                        <Movie fontSize="small" color="primary" />
                      ) : (
                        <Collections fontSize="small" color="primary" />
                      )}
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="body2" fontWeight={600} noWrap>
                          {item.displayName}
                        </Typography>
                        <Typography variant="caption" color="textSecondary" noWrap sx={{ display: 'block' }}>
                          {item.type === 'video'
                            ? item.name
                            : `${item.name} • ${item.records.length} detecções • ${Object.keys(item.images).length} imagens`}
                        </Typography>
                      </Box>
                    </Box>
                    <Tooltip title="Remover item" arrow>
                      <IconButton
                        size="small"
                        color="error"
                        onClick={() => handleRemoveItem(item.name)}
                        aria-label={`remover ${item.displayName}`}
                      >
                        <DeleteOutline fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </Box>
                ))}
              </Stack>
            </Box>
          )}

          <Button
            variant="contained"
            color="primary"
            fullWidth
            size="large"
            endIcon={<ArrowForward />}
            disabled={items.length === 0}
            onClick={() => setStep('service')}
            sx={{ mt: 3, borderRadius: 2, py: 1.4, fontWeight: 'bold', textTransform: 'none', fontSize: '0.95rem' }}
          >
            Continuar
          </Button>
        </CardContent>
      </Card>

      <FullScreenSpinner open={loading} />
    </Box>
  );
}
