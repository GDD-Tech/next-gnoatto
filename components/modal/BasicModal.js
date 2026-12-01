'use client'
import * as React from 'react';
import { useState, useEffect } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import Modal from '@mui/material/Modal';

const style = {
  position: 'absolute',
  top: '50%',
  left: { xs: '50%', md: '75%' },
  transform: 'translate(-50%, -50%)',
  width: 400,
  bgcolor: 'background.paper',
  border: '2px solid #000',
  boxShadow: 24,
  p: 4,
};

export default function BasicModal({ isOpen, onClose, vehicle, left, right, direction, onHandleDirection, isNew }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(isOpen);
  }, [isOpen]);

  const handleClose = () => {
    setOpen(false);
    if (onClose) onClose();
  };

  const maxRaised = vehicle?.eixos != null
    ? Math.min(4, Math.max(0, vehicle.eixos - 2))
    : 4;
  const eixoList = Array.from({ length: maxRaised + 1 }, (_, i) => ({
    id: i,
    value: i,
    name: i,
  }));

  function handleAxles(direction, qty){
    // Fecha o modal mesmo se o registro falhar (antes, um erro ao salvar deixava o modal aberto)
    try {
      onHandleDirection(null, direction, null, qty, isNew);
    } finally {
      handleClose();
    }
  }

  return (
    <Modal 
      open={open} 
      onClose={handleClose} 
      aria-labelledby="modal-modal-title" 
      aria-describedby="modal-modal-description" 
      slotProps={{ backdrop: { sx: { backgroundColor: 'rgba(0, 0, 0, 0.1)' } } }}
    >
      <Box sx={style}>
        <Typography variant="h6" component="h6">
          Selecione a quantidade de eixos erguidos. {vehicle?.description}
        </Typography>

        {['none', 'right'].includes(direction) && 
          <div style={{ marginTop: '8px'}}>
            <Typography variant="subtitle2" color='error'>
              <strong>Direção:</strong> {right}
            </Typography>
            <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
              {eixoList.map((eixo) => (
                <Button key={eixo.id} variant="contained" color="error" onClick={() => handleAxles('right', eixo.value)} >
                  {eixo.value}
                </Button>
              ))}
            </div>
          </div>
        }

        {['none', 'left'].includes(direction) && 
          <div style={{ marginTop: '8px'}}>
            <Typography variant="subtitle2" color='success'>
              <strong>Direção:</strong> {left}
            </Typography>
            <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
              {eixoList.map((eixo) => (
                <Button key={eixo.id} variant="contained" color="success" onClick={() => handleAxles('left', eixo.value)} >
                  {eixo.value}
                </Button>
              ))}
            </div>
          </div>
        }
      </Box>
    </Modal>
  );
}
