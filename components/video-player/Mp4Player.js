'use client'
import { collectUnclassifiedFrames, exportAsZip } from "@/utils/exportUtils";
import { playCountSound } from "@/utils/soundUtils";
import { getVehicles, addVehicle, removeVehicle, clearVehicles, onStorageError } from "@/utils/vehicleStore";
import { clearActiveProject } from "@/utils/projectStore";
import { getVehicleData } from "@/utils/staticVehicles";
import AddIcon from '@mui/icons-material/Add';
import Forward10Icon from '@mui/icons-material/Forward10';
import PauseIcon from '@mui/icons-material/Pause';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import Replay10Icon from '@mui/icons-material/Replay10';
import VideoCallIcon from '@mui/icons-material/VideoCall';
import { Box, Button, FormControl, InputLabel, MenuItem, Select, Typography } from "@mui/material";
import { DateTimePicker } from '@mui/x-date-pickers/DateTimePicker';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import dayjs from 'dayjs';
import 'dayjs/locale/pt-br';
import { useCallback, useEffect, useRef, useState } from 'react';
import { v4 as uuidv4 } from 'uuid';
import DataTable from "../data-table/DataTable";
import BasicModal from "../modal/BasicModal";
import CompleteServiceModal from "../modal/CompleteServiceModal";
import NewVehicleModal from "../modal/NewVehicleModal";
import Toaster from "../toaster/Toaster";
import VehicleItemList from "./VehicleItemList";

// Configure dayjs to use Brazilian Portuguese
dayjs.locale('pt-br');

const MAX_RECOVERY_ATTEMPTS = 3;
const RECOVERY_DELAY_MS = 400;

export default function Mp4Player(props) {
  // props.projectConfig: { serviceTitle, leftDirection, rightDirection, startDateTime } — set when in project mode
  // props.onFolderEnd: called when the video ends in project mode
  const [videoUrl, setVideoUrl] = useState(null);
  const [startDateTime, setStartDateTime] = useState(null);
  const [currentDateTime, setCurrentDateTime] = useState('');
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [serviceTitle, setServiceTitle] = useState('');
  const [leftDirection, setLeftDirection] = useState('');
  const [rightDirection, setRightDirection] = useState('');
  const [vehicleLabel, setVehicleLabel] = useState('');
  const [vehicleDetails, setVehicleDetails] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [newVehicleModalOpen, setNewVehicleModalOpen] = useState(false);
  const [storedVehicles, setStoredVehicles] = useState([]);
  const [toastMessage, setToastMessage] = useState(null);
  const [toastType, setToastType] = useState('warning');
  const [vehicleDirection, setVehicleDirection] = useState('none');
  const [isNewVehicle, setIsNewVehicle] = useState(false);
  const [isPaused, setIsPaused] = useState(true);
  const [completeServiceOpen, setCompleteServiceOpen] = useState(false);

  const videoRef = useRef(null);
  const reattachInputRef = useRef(null);
  const lastSavedVideoTimeRef = useRef(0);
  const lastFileDataRef = useRef(null); // Para comparar dados e evitar re-gerar URL
  const videoUrlRef = useRef(null); // Para gerenciar a revogação da URL manualmente
  const recoveryAttemptsRef = useRef(0);
  const recoveryTimerRef = useRef(null);
  const pendingSeekListenerRef = useRef(null);
  const jumpSecondRef = useRef(null);

  const handleToastMessage = useCallback((message, type) => {
    setToastMessage(message);
    setToastType(type);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setStoredVehicles(getVehicles());
    // Load serviceTitle from localStorage
    const storedTitle = localStorage.getItem('serviceTitle');
    if (storedTitle) {
      setServiceTitle(storedTitle);
    }
    // Load directions from localStorage
    const storedLeftDirection = localStorage.getItem('leftDirection');
    if (storedLeftDirection) {
      setLeftDirection(storedLeftDirection);
    }
    const storedRightDirection = localStorage.getItem('rightDirection');
    if (storedRightDirection) {
      setRightDirection(storedRightDirection);
    }
  }, []);

  // Avisa o usuário se a gravação da contagem falhar
  useEffect(() => onStorageError(() => {
    handleToastMessage("Erro ao salvar a contagem no navegador! Exporte os dados para não perder o progresso.", "error");
  }), [handleToastMessage]);

  // Save serviceTitle to localStorage whenever it changes
  useEffect(() => {
    if (typeof window !== 'undefined' && serviceTitle) {
      localStorage.setItem('serviceTitle', serviceTitle);
    }
  }, [serviceTitle]);

  // Save leftDirection to localStorage whenever it changes
  useEffect(() => {
    if (typeof window !== 'undefined' && leftDirection) {
      localStorage.setItem('leftDirection', leftDirection);
    }
  }, [leftDirection]);

  // Save rightDirection to localStorage whenever it changes
  useEffect(() => {
    if (typeof window !== 'undefined' && rightDirection) {
      localStorage.setItem('rightDirection', rightDirection);
    }
  }, [rightDirection]);

  // Apply project config when entering project mode or changing folders
  useEffect(() => {
    if (!props.projectConfig) return;
    const { serviceTitle: title, leftDirection: left, rightDirection: right, startDateTime: dt } = props.projectConfig;
    if (title) setServiceTitle(title);
    if (left) setLeftDirection(left);
    if (right) setRightDirection(right);
    if (typeof window !== 'undefined') {
      if (title) localStorage.setItem('serviceTitle', title);
      if (left) localStorage.setItem('leftDirection', left);
      if (right) localStorage.setItem('rightDirection', right);
      if (dt) {
        const dtObj = dayjs(dt);
        if (dtObj.isValid()) {
          setStartDateTime(dtObj);
          // Pre-save so the clearVehiclesFlag effect doesn't overwrite with null
          const currentFileName = props.fileName || localStorage.getItem('currentFileName');
          if (currentFileName) localStorage.setItem(`startDateTime_${currentFileName}`, dtObj.toISOString());
        }
      }
    }
  }, [props.projectConfig, props.fileName]);

  // Save startDateTime to localStorage whenever it changes
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const currentFileName = props.fileName || localStorage.getItem('currentFileName');
    if (startDateTime && startDateTime.isValid() && currentFileName) {
      const key = `startDateTime_${currentFileName}`;
      localStorage.setItem(key, startDateTime.toISOString());
    }
  }, [startDateTime, props.fileName]);

  // Load startDateTime from localStorage when file is loaded
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const currentFileName = props.fileName || localStorage.getItem('currentFileName');
    if (currentFileName) {
      const key = `startDateTime_${currentFileName}`;
      const savedDateTime = localStorage.getItem(key);
      if (savedDateTime) {
        const parsed = dayjs(savedDateTime);
        if (parsed.isValid()) {
          setStartDateTime(parsed);
        }
      }
    }
  }, [props.fileName, props.videoFile]);

  // Reload storedVehicles when clearVehiclesFlag changes
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (props.clearVehiclesFlag > 0) {
      const stored = getVehicles();
      setStoredVehicles(stored || []);

      // Sync startDateTime with localStorage in case it was reset
      const currentFileName = props.fileName || localStorage.getItem('currentFileName');
      if (currentFileName) {
        const key = `startDateTime_${currentFileName}`;
        const savedDateTime = localStorage.getItem(key);
        if (!savedDateTime) {
          setStartDateTime(null);
          setCurrentDateTime('');
        }
      }
    }
  }, [props.clearVehiclesFlag, props.fileName]);

  useEffect(() => {
    const file = props.videoFile;
    if (!file) {
      if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
      videoUrlRef.current = null;
      setVideoUrl(null);
      lastFileDataRef.current = null;
      return;
    }

    // Verifica se os dados do arquivo são idênticos aos carregados pela última URL
    const isSameFile = lastFileDataRef.current &&
      lastFileDataRef.current.name === file.name &&
      lastFileDataRef.current.size === file.size &&
      lastFileDataRef.current.lastModified === file.lastModified;

    // Se for o mesmo arquivo e já tivermos uma URL válida, não fazemos nada
    // Isso evita o erro de tela preta causado pela revogação da URL no Strict Mode do React
    if (isSameFile && videoUrl) {
      return;
    }

    // Revoga a URL anterior se existir
    if (videoUrlRef.current) {
      URL.revokeObjectURL(videoUrlRef.current);
    }

    const newUrl = URL.createObjectURL(file);
    videoUrlRef.current = newUrl;
    setVideoUrl(newUrl);
    lastFileDataRef.current = {
      name: file.name,
      size: file.size,
      lastModified: file.lastModified
    };
    // Nota: videoUrl foi removido das dependências intencionalmente para evitar
    // um loop de re-execução. A lógica de comparação via lastFileDataRef já
    // garante que um novo URL só é criado quando o arquivo realmente muda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.videoFile]);

  // Continue from last video time when flag is set (aguarda loadedmetadata se o vídeo ainda não carregou)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const video = videoRef.current;
    if (!props.continueFromLast || !video || !videoUrl) return;

    const vehicles = getVehicles();
    const currentName = props.fileName || props.videoFile?.name || '';
    const folderVehicles = vehicles.filter(v => !v.fileName || !currentName || v.fileName === currentName);
    const lastWithTime = [...folderVehicles].reverse().find(v => (v.videoTime || 0) > 0);
    const targetTime = Math.max(lastWithTime?.videoTime || 0, props.savedVideoTime || 0);
    if (targetTime <= 0) return;

    const applySeek = () => {
      const clamped = Number.isFinite(video.duration) ? Math.min(targetTime, video.duration) : targetTime;
      video.currentTime = clamped;
    };

    if (video.readyState >= 1) {
      applySeek();
      return;
    }

    video.addEventListener('loadedmetadata', applySeek, { once: true });
    return () => video.removeEventListener('loadedmetadata', applySeek);
  }, [props.continueFromLast, props.fileName, props.videoFile, props.savedVideoTime, videoUrl]);

  // ── Auto-recovery: detecta frames corrompidos e pula 1s à frente (com limite) ──
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !videoUrl) return;

    recoveryAttemptsRef.current = 0;

    function clearPendingRecovery() {
      if (recoveryTimerRef.current) {
        clearTimeout(recoveryTimerRef.current);
        recoveryTimerRef.current = null;
      }
      if (pendingSeekListenerRef.current) {
        video.removeEventListener('loadedmetadata', pendingSeekListenerRef.current);
        pendingSeekListenerRef.current = null;
      }
    }

    function onPlaying() {
      recoveryAttemptsRef.current = 0;
    }

    function onError() {
      const currentVideo = videoRef.current;
      if (!currentVideo) return;

      clearPendingRecovery();

      if (recoveryAttemptsRef.current >= MAX_RECOVERY_ATTEMPTS) {
        console.error('[AutoRecovery] Limite de tentativas atingido. Interrompendo recuperação automática.');
        setIsPaused(true);
        handleToastMessage(
          'Erro ao reproduzir o vídeo. Tente pular alguns segundos ou selecionar o vídeo novamente.',
          'error'
        );
        return;
      }

      recoveryAttemptsRef.current += 1;
      const attempt = recoveryAttemptsRef.current;
      console.warn(`[AutoRecovery] Travamento detectado em ${currentVideo.currentTime}s (tentativa ${attempt}/${MAX_RECOVERY_ATTEMPTS})`);

      recoveryTimerRef.current = setTimeout(() => {
        recoveryTimerRef.current = null;
        jumpSecondRef.current?.(1);
      }, RECOVERY_DELAY_MS * attempt);
    }

    video.addEventListener('error', onError);
    video.addEventListener('playing', onPlaying);

    return () => {
      clearPendingRecovery();
      video.removeEventListener('error', onError);
      video.removeEventListener('playing', onPlaying);
    };
  }, [videoUrl, handleToastMessage]);

  // Limpeza final ao desmontar o componente
  useEffect(() => {
    return () => {
      if (recoveryTimerRef.current) {
        clearTimeout(recoveryTimerRef.current);
      }
      if (videoUrlRef.current) {
        URL.revokeObjectURL(videoUrlRef.current);
      }
      // Cancela qualquer frame de animação pendente
      if (timeUpdateRafRef.current) {
        cancelAnimationFrame(timeUpdateRafRef.current);
      }
    };
  }, []);

  const calculateCurrentDateTime = useCallback(() => {
    if (!startDateTime || !videoRef.current) return '';

    // startDateTime is now a dayjs object
    const videoTimeSeconds = videoRef.current.currentTime;
    const currentDate = startDateTime.add(videoTimeSeconds, 'second');

    return currentDate.format('DD/MM/YYYY HH:mm:ss');
  }, [startDateTime]);

  const handlePlayPause = useCallback(() => {
    if (!videoRef.current) return;

    if (videoRef.current.paused) {
      videoRef.current.play();
      setIsPaused(false);
    } else {
      videoRef.current.pause();
      setIsPaused(true);
      // Calculate and update current date/time when paused
      const videoTimeSeconds = videoRef.current.currentTime;
      if (startDateTime) {
        const currentDate = startDateTime.add(videoTimeSeconds, 'second');
        setCurrentDateTime(currentDate.format('DD/MM/YYYY HH:mm:ss'));
      }
    }
  }, [startDateTime]);

  // Handle spacebar key press for play/pause
  useEffect(() => {
    const handleKeyPress = (event) => {
      // Check if spacebar was pressed and video is loaded
      if (event.code === 'Space' && videoRef.current && videoUrl) {
        // Don't trigger play/pause if user is typing in an input field
        const activeElement = document.activeElement;
        const isTyping = activeElement && (
          activeElement.tagName === 'INPUT' ||
          activeElement.tagName === 'TEXTAREA' ||
          activeElement.isContentEditable
        );

        if (!isTyping) {
          // Prevent default spacebar behavior (page scroll)
          event.preventDefault();
          handlePlayPause();
        }
      }
    };

    // Add event listener
    window.addEventListener('keydown', handleKeyPress);

    // Cleanup
    return () => {
      window.removeEventListener('keydown', handleKeyPress);
    };
  }, [videoUrl, handlePlayPause]); // Re-attach listener when videoUrl or handlePlayPause changes

  const handleSpeedChange = (event) => {
    const speed = event.target.value;
    setPlaybackSpeed(speed);
    if (videoRef.current) {
      videoRef.current.playbackRate = speed;
    }
  };

  const timeUpdateRafRef = useRef(null);
  const currentDateTimeRef = useRef('');

  const { onVideoTimeChange } = props;

  const handleTimeUpdate = useCallback(() => {
    if (!isPaused && startDateTime) {
      if (timeUpdateRafRef.current) {
        cancelAnimationFrame(timeUpdateRafRef.current);
      }
      timeUpdateRafRef.current = requestAnimationFrame(() => {
        currentDateTimeRef.current = calculateCurrentDateTime();
        timeUpdateRafRef.current = null;
      });
    }
    if (videoRef.current && typeof onVideoTimeChange === 'function') {
      const now = videoRef.current.currentTime || 0;
      if (Math.abs(now - lastSavedVideoTimeRef.current) >= 5) {
        lastSavedVideoTimeRef.current = now;
        onVideoTimeChange(now);
      }
    }
  }, [isPaused, startDateTime, calculateCurrentDateTime, onVideoTimeChange]);

  const latestRef = useRef({});
  latestRef.current = {
    startDateTime,
    serviceTitle,
    leftDirection,
    rightDirection,
    vehicleLabel,
    vehicleDetails,
    fileName: props.fileName || props.videoFile?.name || '',
    onVideoTimeChange: props.onVideoTimeChange,
    playbackSpeed,
  };

  const handleDirection = useCallback((label, direction, vehicle, axles) => {
    const {
      startDateTime: curStart,
      serviceTitle: curTitle,
      leftDirection: curLeft,
      rightDirection: curRight,
      vehicleLabel: curLabel,
      vehicleDetails: curDetails,
      fileName: curFileName,
      onVideoTimeChange: curOnTimeChange,
    } = latestRef.current;

    // Always calculate current date/time from video
    if (!curStart || !videoRef.current) {
      handleToastMessage("Selecione uma data/hora inicial!", "warning");
      return;
    }

    const videoTimeSeconds = videoRef.current.currentTime;
    const calculatedDate = curStart.add(videoTimeSeconds, 'second');

    setCurrentDateTime(calculatedDate.format('DD/MM/YYYY HH:mm:ss'));

    const dateStr = calculatedDate.format('YYYY-MM-DD');
    const timeStr = calculatedDate.format('HH:mm:ss');

    const object = {
      id: uuidv4(),
      trackId: '',
      time: timeStr,
      date: dateStr,
      direction: direction === 'left' ? curLeft : curRight,
      fromTo: direction === 'left' ? (curRight + " - " + curLeft) : (curLeft + " - " + curRight),
      type: vehicle?.exportName ?? curDetails?.exportName,
      category: label ?? curLabel,
      typeLabel: vehicle?.description ?? curDetails?.description ?? '',
      predictedClass: '',
      raisedAxles: axles,
      fileName: curFileName,
      videoTime: videoRef.current?.currentTime || 0
    };

    if (!curTitle) {
      handleToastMessage("Titulo do Serviço não pode estar vazio!", "warning");
      return;
    }
    if (!object.direction || !curLeft || !curRight) {
      handleToastMessage("Direções não podem estar vazias!", "warning");
      return;
    }

    // Gravação incremental imediata no IndexedDB (1 registro por clique, O(1))
    const updatedList = addVehicle(object);
    setStoredVehicles(updatedList);
    if (typeof curOnTimeChange === 'function') {
      lastSavedVideoTimeRef.current = videoTimeSeconds;
      curOnTimeChange(videoTimeSeconds);
    }

    playCountSound();
    handleToastMessage("Veículo adicionado!", "success");
  }, [handleToastMessage]);

  const jumpSecond = useCallback((time = 1) => {
    const video = videoRef.current;
    if (!video) return;
    const duration = Number.isFinite(video.duration) ? video.duration : Infinity;
    const targetTime = video.currentTime + time;
    if (targetTime >= duration) {
      setIsPaused(true);
      return;
    }

    if (pendingSeekListenerRef.current) {
      video.removeEventListener('loadedmetadata', pendingSeekListenerRef.current);
      pendingSeekListenerRef.current = null;
    }

    const onLoadedMetadata = () => {
      video.removeEventListener('loadedmetadata', onLoadedMetadata);
      if (pendingSeekListenerRef.current === onLoadedMetadata) {
        pendingSeekListenerRef.current = null;
      }
      video.currentTime = targetTime;
      video.playbackRate = latestRef.current.playbackSpeed;
      video.play().then(() => setIsPaused(false)).catch(() => { });
    };

    pendingSeekListenerRef.current = onLoadedMetadata;
    video.addEventListener('loadedmetadata', onLoadedMetadata);
    video.load();
  }, []);

  jumpSecondRef.current = jumpSecond;

  const handleVehicleClick = useCallback((direction, label, vehicle, isNew) => {
    const { startDateTime: curStart } = latestRef.current;
    // Calculate current time when clicking vehicle
    if (!curStart || !videoRef.current) {
      handleToastMessage("Selecione uma data/hora inicial!", "warning");
      return;
    }

    if (!videoRef.current.paused) {
      videoRef.current.pause();
      setIsPaused(true);
    }

    // Calculate and update current date/time
    const videoTimeSeconds = videoRef.current.currentTime;
    const calculatedDate = curStart.add(videoTimeSeconds, 'second');
    const calculatedDateTime = calculatedDate.format('DD/MM/YYYY HH:mm:ss');
    setCurrentDateTime(calculatedDateTime);

    setVehicleLabel(label);
    setVehicleDetails(vehicle);
    setVehicleDirection(direction);
    setModalOpen(true);
    setIsNewVehicle(isNew);
  }, [handleToastMessage]);

  const resetToastMessage = useCallback(() => {
    setToastMessage(null);
    setToastType('warning');
  }, []);

  const deleteRow = useCallback((row) => {
    const newList = removeVehicle(row.id);
    setStoredVehicles(newList);
  }, []);

  const deleteAll = useCallback(() => {
    setStoredVehicles([]);
    clearVehicles();
  }, []);

  const handleAddNewVehicle = () => {
    if (!serviceTitle) {
      handleToastMessage("Titulo do Serviço não pode estar vazio!", "warning");
      return;
    }
    if (!leftDirection || !rightDirection) {
      handleToastMessage("Direções não podem estar vazias!", "warning");
      return;
    }
    if (!startDateTime || !videoRef.current) {
      handleToastMessage("Selecione uma data/hora inicial!", "warning");
      return;
    }

    // Calculate and update current date/time
    const videoTimeSeconds = videoRef.current.currentTime;
    const calculatedDate = startDateTime.add(videoTimeSeconds, 'second');
    const calculatedDateTime = calculatedDate.format('DD/MM/YYYY HH:mm:ss');
    setCurrentDateTime(calculatedDateTime);

    setNewVehicleModalOpen(true);
  };

  const handleCompleteService = () => {
    if (!serviceTitle) {
      handleToastMessage("Titulo do Serviço não pode estar vazio para completar!", "warning");
      return;
    }
    if (storedVehicles.length === 0) {
      handleToastMessage("Não há dados para exportar!", "warning");
      return;
    }
    setCompleteServiceOpen(true);
  };

  const handleConfirmCompleteService = async () => {
    try {
      // Export vehicles and axles as ZIP (including any unclassified frames across all project frame folders)
      const unclassifiedFrames = collectUnclassifiedFrames(props.projectFolders, storedVehicles);
      await exportAsZip(storedVehicles, serviceTitle, unclassifiedFrames, {
        left: leftDirection,
        right: rightDirection,
        sequence: props.completedItems ?? [],
      });

      // Clear all data
      const currentFileName = props.fileName || localStorage.getItem('currentFileName');
      await clearVehicles();
      await clearActiveProject();
      localStorage.removeItem('serviceTitle');
      localStorage.removeItem('leftDirection');
      localStorage.removeItem('rightDirection');
      if (currentFileName) {
        localStorage.removeItem(`startDateTime_${currentFileName}`);
      }

      setStoredVehicles([]);
      setServiceTitle('');
      setLeftDirection('');
      setRightDirection('');
      setStartDateTime(null);
      localStorage.removeItem('currentFileName');

      setCompleteServiceOpen(false);
      handleToastMessage("Serviço completado com sucesso!", "success");
      if (typeof props.onServiceCompleted === 'function') props.onServiceCompleted();
    } catch (error) {
      console.error('Error completing service:', error);
      handleToastMessage("Erro ao completar serviço: " + error.message, "error");
    }
  };

  return (
    <>
      <Box sx={{ display: 'flex', flexDirection: { xs: 'column', lg: 'row' }, gap: 2, justifyContent: 'center', p: 1 }}>
        <Box sx={{ p: 0.5, width: '100%', maxWidth: { xs: '100%', lg: '48vw' } }}>
          {/* Info bar: serviço + direções + ações */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 1 }}>
            <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
              <Box>
                <Typography component="span" sx={{ color: 'text.secondary', fontWeight: 'bold', fontSize: '1.15rem' }}>Serviço: </Typography>
                <Typography component="span" sx={{ fontWeight: 600, color: 'primary.main', fontSize: '1.15rem' }}>{serviceTitle}</Typography>
              </Box>
              <Box>
                <Typography variant="caption" component="span" sx={{ color: '#d32f2f', fontWeight: 'bold', fontSize: '0.844rem' }}>Esquerda: </Typography>
                <Typography variant="body2" component="span" sx={{ fontSize: '0.975rem' }}>{leftDirection}</Typography>
              </Box>
              <Box>
                <Typography variant="caption" component="span" sx={{ color: '#2e7d32', fontWeight: 'bold', fontSize: '0.844rem' }}>Direita: </Typography>
                <Typography variant="body2" component="span" sx={{ fontSize: '0.975rem' }}>{rightDirection}</Typography>
              </Box>
            </Box>
            <Button variant="contained" color="primary" onClick={handleAddNewVehicle}>
              <AddIcon />
            </Button>
            <Button variant="contained" color="success" onClick={handleCompleteService} disabled={!serviceTitle || storedVehicles.length === 0} sx={{ whiteSpace: 'nowrap' }}>
              Completar Serviço
            </Button>
          </Box>

          {/* Player de Vídeo */}
          {videoUrl ? (
            <Box sx={{ mb: 2 }}>
              <video
                ref={videoRef}
                src={videoUrl}
                preload="auto"
                controls
                onTimeUpdate={handleTimeUpdate}
                onPause={() => {
                  setIsPaused(true);
                  const calculatedDateTime = calculateCurrentDateTime();
                  setCurrentDateTime(calculatedDateTime);
                  if (videoRef.current && typeof props.onVideoTimeChange === 'function') {
                    lastSavedVideoTimeRef.current = videoRef.current.currentTime || 0;
                    props.onVideoTimeChange(videoRef.current.currentTime || 0);
                  }
                }}
                onPlay={() => setIsPaused(false)}
                onEnded={() => setIsPaused(true)}
                style={{ width: '100%', maxHeight: '600px', borderRadius: '8px' }}
              />
            </Box>
          ) : (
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
                Arquivo de vídeo não disponível em cache local ({props.itemName || props.fileName})
              </Typography>
              <Typography variant="body2" color="textSecondary" sx={{ mb: 2 }}>
                Seus registros salvos estão preservados. Selecione o vídeo novamente para continuar de onde parou.
              </Typography>
              <input
                ref={reattachInputRef}
                type="file"
                accept="video/*"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file && typeof props.onReattachVideo === 'function') {
                    props.onReattachVideo(props.itemName, file);
                  }
                  if (reattachInputRef.current) reattachInputRef.current.value = '';
                }}
              />
              <Button
                variant="contained"
                color="primary"
                startIcon={<VideoCallIcon />}
                onClick={() => reattachInputRef.current?.click()}
              >
                Selecionar Vídeo Novamente
              </Button>
            </Box>
          )}

          {/* Campos de Controle */}
          <Box sx={{ display: 'flex', flexDirection: 'row', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
            <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="pt-br">
              <DateTimePicker
                label="Data/Hora Inicial"
                value={startDateTime}
                onChange={(newValue) => setStartDateTime(newValue)}
                format="DD/MM/YYYY HH:mm:ss"
                ampm={false}
                views={['year', 'month', 'day', 'hours', 'minutes', 'seconds']}
                timeSteps={{ minutes: 1, seconds: 1 }}
                slotProps={{
                  textField: {
                    size: "small",
                    sx: { minWidth: 200, flex: 1 },
                    color: "primary",
                    focused: true
                  }
                }}
              />
            </LocalizationProvider>

            <Button variant="contained" color="primary" disableElevation disabled={!videoUrl} onClick={() => { if (videoRef.current) videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 10); }} sx={{ flex: '0 0 auto', alignSelf: 'center', minWidth: 0 }}>
              <Replay10Icon />
            </Button>
            <Button variant="contained" color="primary" disableElevation disabled={!videoUrl} onClick={handlePlayPause} sx={{ flex: '0 0 auto', alignSelf: 'center', minWidth: 0 }}>
              {isPaused ? <PlayArrowIcon /> : <PauseIcon />}
            </Button>
            <Button variant="contained" color="primary" disableElevation disabled={!videoUrl} onClick={() => { if (videoRef.current) videoRef.current.currentTime = Math.min(videoRef.current.duration || 0, videoRef.current.currentTime + 10); }} sx={{ flex: '0 0 auto', alignSelf: 'center', minWidth: 0 }}>
              <Forward10Icon />
            </Button>
            <FormControl size="small" sx={{ minWidth: 120, flex: '0 0 auto' }}>
              <InputLabel>Velocidade</InputLabel>
              <Select
                value={playbackSpeed}
                label="Velocidade"
                onChange={handleSpeedChange}
              >
                <MenuItem value={1}>1x</MenuItem>
                <MenuItem value={2}>2x</MenuItem>
                <MenuItem value={3}>3x</MenuItem>
                <MenuItem value={4}>4x</MenuItem>
                <MenuItem value={5}>5x</MenuItem>
                <MenuItem value={6}>6x</MenuItem>
              </Select>
            </FormControl>

            <Button
              variant="contained"
              color="primary"
              disableElevation
              disabled={!videoUrl}
              onClick={() => {
                if (videoRef.current) {
                  const maxTime = Number.isFinite(videoRef.current.duration) ? videoRef.current.duration : Infinity;
                  videoRef.current.currentTime = Math.min(maxTime, videoRef.current.currentTime + 1);
                }
              }}
              sx={{ textTransform: 'none', flex: '0 0 auto', whiteSpace: 'nowrap', alignSelf: 'center' }}
            >
              PULAR 1s
            </Button>
          </Box>
        </Box>

        <Box sx={{ p: 0.5, width: '100%', maxWidth: { xs: '100%', lg: '52vw' } }}>
          <Box sx={{ pt: 1 }}>
            <Typography variant="h5" sx={{ color: theme => theme.palette.mode === 'dark' ? '#fff' : '#22423A', fontWeight: 'bold', mb: 1.5 }}>
              Painel de Veiculos
            </Typography>
            <div className='gno-flex-column'>
              <VehicleItemList
                vehicleList={getVehicleData('passeio')}
                onVehicleClick={handleVehicleClick}
                onHandleDirection={handleDirection}
                label={'Passeio'}
                isNew={false}
              />
              <VehicleItemList
                vehicleList={getVehicleData('onibus')}
                onVehicleClick={handleVehicleClick}
                onHandleDirection={handleDirection}
                label={'Onibus'}
                isNew={false}
              />
              <VehicleItemList
                vehicleList={getVehicleData('caminhao')}
                onVehicleClick={handleVehicleClick}
                onHandleDirection={handleDirection}
                label={'Caminhão'}
                isNew={false}
              />
            </div>
          </Box>
        </Box>
      </Box>

      <Box>
        <BasicModal
          isOpen={modalOpen}
          onClose={() => setModalOpen(false)}
          vehicle={vehicleDetails}
          left={leftDirection}
          right={rightDirection}
          direction={vehicleDirection}
          onHandleDirection={handleDirection}
          isNew={isNewVehicle}
        />
        <NewVehicleModal
          isOpen={newVehicleModalOpen}
          onClose={() => setNewVehicleModalOpen(false)}
          getVehicleData={getVehicleData}
          handleVehicleClick={handleVehicleClick}
          handleDirection={handleDirection}
          leftDirection={leftDirection}
          rightDirection={rightDirection}
        />
        {toastMessage && <Toaster key={toastMessage + toastType} message={toastMessage} type={toastType} onReset={resetToastMessage} />}
        {storedVehicles.length > 0 && (
          <DataTable
            vehicleList={storedVehicles}
            onDelete={deleteRow}
            onDeleteAll={deleteAll}
            openResetDialog={props.resetRequest}
            onResetDialogOpened={props.onResetHandled}
          />
        )}
        <CompleteServiceModal
          open={completeServiceOpen}
          onClose={() => setCompleteServiceOpen(false)}
          onConfirm={handleConfirmCompleteService}
          serviceTitle={serviceTitle}
          vehicleFileName={`${serviceTitle.replace(/[^a-z0-9_\-]/gi, '_')}_contagem_veiculos_[timestamp].csv`}
          axleFileName={`${serviceTitle.replace(/[^a-z0-9_\-]/gi, '_')}_contagem_eixos_[timestamp].csv`}
          completedItems={props.completedItems ?? []}
        />
      </Box>
    </>
  );
}