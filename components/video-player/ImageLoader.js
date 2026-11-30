'use client'
import { getVehicleData } from "@/utils/staticVehicles";
import AddIcon from '@mui/icons-material/Add';
import { Box, Button, Typography } from "@mui/material";
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { v4 as uuidv4 } from 'uuid';

import { exportAsZip } from "@/utils/exportUtils";
import { playCountSound } from "@/utils/soundUtils";
import { getVehicles, saveVehicles, clearVehicles, onStorageError } from "@/utils/vehicleStore";
import DataTable from "../data-table/DataTable";
import BasicModal from "../modal/BasicModal";
import CompleteServiceModal from "../modal/CompleteServiceModal";
import NewVehicleModal from "../modal/NewVehicleModal";
import Toaster from "../toaster/Toaster";
import ImportFile from "./ImportFile";
import VehicleItemList from "./VehicleItemList";

const SUGGESTION_CATEGORIES = [
  ['passeio', 'Passeio'],
  ['onibus', 'Onibus'],
  ['caminhao', 'Caminhão'],
];

// O modelo ML emite 3M6/4DI, mas na interface exibimos 3T6/4S3 (exportUtils remapeia de volta na exportação)
const SUGGESTION_REMAP = {
  '3m6': '3t6',
  '4di': '4s3',
};

export default function ImageLoader(props) {
  // props.projectConfig: { serviceTitle, leftDirection, rightDirection } — set when in project mode
  // props.onFolderEnd: called when the last frame of this folder is classified
  const [selectedVehicle, setSelectedVehicle] = useState(null);
  const [vehicleDetails, setVehicleDetails] = useState(null);
  const [serviceTitle, setServiceTitle] = useState('');
  const [leftDirection, setLeftDirection] = useState('');
  const [rightDirection, setRightDirection] = useState('');
  const [vehicleLabel, setVehicleLabel] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [newVehicleModalOpen, setNewVehicleModalOpen] = useState(false);
  const [storedVehicles, setStoredVehicles] = useState([]);
  const [toastMessage, setToastMessage] = useState(null);
  const [toastType, setToastType] = useState('warning');
  const [vehicleDirection, setVehicleDirection] = useState('none');
  const [isNewVehicle, setIsNewVehicle] = useState(false);
  const [completeServiceOpen, setCompleteServiceOpen] = useState(false);

  // Calcula o último trackId tratado de forma síncrona durante o render,
  // garantindo que ImportFile já receba o valor correto antes de rodar seus efeitos.
  const startTrackId = useMemo(() => {
    if (!props.continueFromLast) return null;
    if (typeof window === 'undefined') return null;
    const vehicles = getVehicles();
    if (!vehicles || vehicles.length === 0) return null;
    try {
      const lastVehicleWithTrackId = vehicles
        .filter(v => v.trackId && v.trackId !== '')
        .sort((a, b) => parseInt(b.trackId) - parseInt(a.trackId))[0];
      return lastVehicleWithTrackId?.trackId ?? null;
    } catch {
      return null;
    }
  // props.loadVersion garante recomputo mesmo quando continueFromLast já era true
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.continueFromLast, props.loadVersion]);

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
  }), []);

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

  // Apply project config (serviceTitle, directions) when entering project mode or changing folders
  useEffect(() => {
    if (!props.projectConfig) return;
    const { serviceTitle: title, leftDirection: left, rightDirection: right } = props.projectConfig;
    if (title) setServiceTitle(title);
    if (left) setLeftDirection(left);
    if (right) setRightDirection(right);
    if (typeof window !== 'undefined') {
      if (title) localStorage.setItem('serviceTitle', title);
      if (left) localStorage.setItem('leftDirection', left);
      if (right) localStorage.setItem('rightDirection', right);
    }
  }, [props.projectConfig]);

  // Reload storedVehicles when clearVehiclesFlag changes
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (props.clearVehiclesFlag > 0) {
      const stored = getVehicles();
      setStoredVehicles(stored || []);
    }
  }, [props.clearVehiclesFlag]);

  // Continue from last record when flag is set
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (props.continueFromLast && props.loadedRecords && props.loadedRecords.length > 0 && startTrackId) {
      const lastStored = storedVehicles[storedVehicles.length - 1];
      let record = null;
      if (lastStored?.sequenceId != null) {
        record = props.loadedRecords.find(r => r.sequence_id != null && String(r.sequence_id) === String(lastStored.sequenceId));
      }
      if (!record) {
        record = props.loadedRecords.find(r => String(r.track_id) === String(startTrackId));
      }
      if (record) {
        setSelectedVehicle(record);
      }
    }
  }, [props.continueFromLast, props.loadedRecords, startTrackId, storedVehicles]);


  const handleDirection = (label, direction, vehicle, axles, isNew) => {
    const object = {
      id: uuidv4(),
      trackId: isNew ? '' : selectedVehicle?.track_id,
      sequenceId: isNew ? null : (selectedVehicle?.sequence_id ?? null),
      time: selectedVehicle?.time,
      date: selectedVehicle?.date,
      direction: direction === 'left' ? leftDirection : rightDirection,
      fromTo: direction === 'left' ? (rightDirection + " - " + leftDirection) : (leftDirection + " - " + rightDirection),
      type: vehicle?.exportName ?? vehicleDetails?.exportName,
      category: label ?? vehicleLabel,
      typeLabel: vehicle?.description ?? vehicleDetails?.description ?? '',
      predictedClass: selectedVehicle?.class_name ?? selectedVehicle?.predicted_class ?? selectedVehicle?.class ?? '',
      raisedAxles: axles,
      fileName: props.fileName || '',
      videoTime: 0,
      frame: selectedVehicle?.frame ?? null,
    }

    if (!isValidData(object)) {
      return;
    }

    const updatedList = [...storedVehicles, object];
    setStoredVehicles(updatedList);
    // Gravação assíncrona no IndexedDB — nunca lança exceção (falhas viram toast de erro)
    saveVehicles(updatedList);

    playCountSound();
    handleToastMessage("Veículo adicionado!", "success");

    if (!isNew) {
      try {
        if (nextFnRef.current) nextFnRef.current();
      } catch (e) {
        console.error('error calling registered next function', e);
      }
    }
  }

  function handleToastMessage(message, type) {
    setToastMessage(message);
    setToastType(type);
  }

  function isValidData(data) {
    if (!serviceTitle) {
      handleToastMessage("Titulo do Serviço não pode estar vazio!", "warning");
      return false;
    }
    if (!data.direction || !leftDirection || !rightDirection) {
      handleToastMessage("Direções não podem estar vazias!", "warning");
      return false;
    }
    return true;
  }

  const handleVehicleClick = (direction, label, vehicle, isNew) => {
    setVehicleLabel(label);
    setVehicleDetails(vehicle);
    setVehicleDirection(direction);
    setModalOpen(true);
    setIsNewVehicle(isNew)
  };

  const handleVehicleSelect = useCallback((vehicle) => {
    setSelectedVehicle(vehicle);
  }, []);

  // Sugestão da IA: resolve predicted_subclass (exportName) + direction ("left"/"right") do registro atual
  const suggestion = useMemo(() => {
    const subclass = selectedVehicle?.predicted_subclass;
    const direction = String(selectedVehicle?.direction ?? '').toLowerCase();
    if (!subclass || (direction !== 'left' && direction !== 'right')) return null;
    const rawTarget = String(subclass).trim().toLowerCase();
    const target = SUGGESTION_REMAP[rawTarget] ?? rawTarget;
    for (const [type, label] of SUGGESTION_CATEGORIES) {
      const vehicle = getVehicleData(type).find(v => String(v.exportName).toLowerCase() === target);
      if (vehicle) {
        // Popper de eixos só para veículos que podem ter eixo erguido (mesma regra do modal do painel)
        const canRaiseAxles = label === 'Caminhão' && !vehicle.noRaisedAxles;
        return { label, vehicle, direction, considerAxes: selectedVehicle?.consider_axes === true && canRaiseAxles };
      }
    }
    return null;
  }, [selectedVehicle]);

  const handleApplySuggestion = (axles = 0) => {
    if (!suggestion) return;
    handleDirection(suggestion.label, suggestion.direction, suggestion.vehicle, axles, false);
  };

  const resetToastMessage = () => {
    setToastMessage(null);
  }

  const deleteRow = (row) => {
    const newList = storedVehicles.filter(item => item.id !== row.id);
    setStoredVehicles(newList);
    saveVehicles(newList);
  }

  const deleteAll = () => {
    setStoredVehicles([]);
    clearVehicles();
  }

  const handleAddNewVehicle = () => {
    if (!serviceTitle) {
      handleToastMessage("Titulo do Serviço não pode estar vazio!", "warning");
      return;
    }
    if (!leftDirection || !rightDirection) {
      handleToastMessage("Direções não podem estar vazias!", "warning");
      return;
    }
    setNewVehicleModalOpen(true);
  }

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
      const classifiedTrackIds = new Set(storedVehicles.map(v => String(v.trackId)).filter(Boolean));
      const unclassifiedFrames = (props.loadedRecords || []).filter(r => !classifiedTrackIds.has(String(r.track_id)));
      await exportAsZip(storedVehicles, serviceTitle, unclassifiedFrames, {
        left: leftDirection,
        right: rightDirection,
        sequence: props.completedItems ?? [],
      });

      // Clear all data
      clearVehicles();
      localStorage.removeItem('serviceTitle');
      localStorage.removeItem('leftDirection');
      localStorage.removeItem('rightDirection');

      setStoredVehicles([]);
      setServiceTitle('');
      setLeftDirection('');
      setRightDirection('');

      setCompleteServiceOpen(false);
      handleToastMessage("Serviço completado com sucesso!", "success");
      if (typeof props.onServiceCompleted === 'function') props.onServiceCompleted();
    } catch (error) {
      console.error('Error completing service:', error);
      handleToastMessage("Erro ao completar serviço: " + error.message, "error");
    }
  };

  const nextFnRef = useRef(null);

  return (
    <>
      <Box sx={{ display: 'flex', flexDirection: { xs: 'column', lg: 'row' }, gap: 2, justifyContent: 'center', p: 1 }}>
        <Box sx={{ p: 0.5, width: '100%', maxWidth: { xs: '100%', lg: '48vw' } }}>
          {selectedVehicle && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 1 }}>
              {/* Desktop info layout */}
              <Box sx={{ display: { xs: 'none', lg: 'flex' }, flex: 1, minWidth: 0, flexDirection: 'column', gap: 0.25 }}>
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
              <Button variant="contained" color="primary" onClick={handleAddNewVehicle}><AddIcon /></Button>
              <Button variant="contained" color="success" onClick={handleCompleteService} disabled={!serviceTitle || storedVehicles.length === 0} sx={{ whiteSpace: 'nowrap' }}>
                Completar Serviço
              </Button>
            </Box>
          )}
          <ImportFile onVehicleSelect={handleVehicleSelect} storedVehicles={storedVehicles} registros={props?.loadedRecords ?? []} imagens={props?.loadedImages ?? {}} registerNext={(fn) => (nextFnRef.current = fn)} startTrackId={startTrackId} loadVersion={props.loadVersion} onFolderComplete={props.onFolderEnd} fileName={props.fileName || ''} suggestion={suggestion} onApplySuggestion={handleApplySuggestion} />
        </Box>
        {selectedVehicle && (
          <Box sx={{ p: 0.5, width: '100%', maxWidth: { xs: '100%', lg: '52vw' } }}>
            <Box sx={{ pt: 1 }}>
              <Typography variant="h5" sx={{ color: theme => theme.palette.mode === 'dark' ? '#fff' : '#22423A', fontWeight: 'bold', mb: 1.5 }}>
                Painel de Veículos
              </Typography>
              <div className='gno-flex-column'>
                <VehicleItemList vehicleList={getVehicleData('passeio')} onVehicleClick={handleVehicleClick} onHandleDirection={handleDirection} label={'Passeio'} left={leftDirection} right={rightDirection} isNew={false}></VehicleItemList>
                <VehicleItemList vehicleList={getVehicleData('onibus')} onVehicleClick={handleVehicleClick} onHandleDirection={handleDirection} label={'Onibus'} left={leftDirection} right={rightDirection} isNew={false}></VehicleItemList>
                <VehicleItemList vehicleList={getVehicleData('caminhao')} onVehicleClick={handleVehicleClick} onHandleDirection={handleDirection} label={'Caminhão'} left={leftDirection} right={rightDirection} isNew={false}></VehicleItemList>
              </div>
            </Box>
          </Box>
        )}
      </Box>
      {selectedVehicle && (
        <Box>
          <BasicModal
            isOpen={modalOpen}
            onClose={() => setModalOpen(false)}
            vehicle={selectedVehicle}
            left={leftDirection}
            right={rightDirection}
            direction={vehicleDirection}
            onHandleDirection={handleDirection}
            isNew={isNewVehicle}
          />
          <NewVehicleModal isOpen={newVehicleModalOpen} onClose={() => setNewVehicleModalOpen(false)} getVehicleData={getVehicleData} handleVehicleClick={handleVehicleClick} handleDirection={handleDirection} leftDirection={leftDirection} rightDirection={rightDirection} />
          {toastMessage && <Toaster message={toastMessage} type={toastType} onReset={resetToastMessage} />}
          {storedVehicles.length > 0 && (
            <DataTable vehicleList={storedVehicles} onDelete={deleteRow} onDeleteAll={deleteAll} openResetDialog={props.resetRequest} onResetDialogOpened={props.onResetHandled} />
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
      )}
    </>
  );
}
