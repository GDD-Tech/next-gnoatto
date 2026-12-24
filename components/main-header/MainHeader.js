'use client'
import * as React from 'react';
import PropTypes from 'prop-types';
import AppBar from '@mui/material/AppBar';
import Box from '@mui/material/Box';
import CssBaseline from '@mui/material/CssBaseline';
import Divider from '@mui/material/Divider';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import MenuIcon from '@mui/icons-material/Menu';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import Switch from '@mui/material/Switch';
import Image from 'next/image';
import logo from '@/assets/logo.jpg';
import { buildItemsFromEntries, buildVideoItems, fileListToEntries } from '@/utils/projectReader';
import FullScreenSpinner from '../utility/FullScreenSpinner';
import { AddCircleOutline, CreateNewFolder, DarkMode, LightMode, VideoCall } from '@mui/icons-material';

const drawerWidth = 240;

function MainHeader(props) {
  const { window: muiWindow, isProjectOpen = false } = props;
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [menuAnchorEl, setMenuAnchorEl] = React.useState(null);

  const videoInputRef = React.useRef(null);
  const framesInputRef = React.useRef(null);

  const handleDrawerToggle = () => setMobileOpen(prev => !prev);
  const handleCloseMenu = () => setMenuAnchorEl(null);

  const triggerAddVideos = () => {
    handleCloseMenu();
    if (mobileOpen) setMobileOpen(false);
    videoInputRef.current?.click();
  };

  const triggerAddFrames = () => {
    handleCloseMenu();
    if (mobileOpen) setMobileOpen(false);
    framesInputRef.current?.click();
  };

  async function handleVideosUpload(event) {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    setLoading(true);
    setTimeout(async () => {
      try {
        const videoItems = buildVideoItems(files);
        await props.onAddMedia?.(videoItems);
      } catch (error) {
        console.error('Erro ao adicionar vídeos:', error);
        alert('Erro ao adicionar vídeos:\n' + error.message);
      } finally {
        setLoading(false);
        if (videoInputRef.current) videoInputRef.current.value = '';
      }
    }, 80);
  }

  async function handleFramesUpload(event) {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    const fileArray = Array.from(files);
    if (framesInputRef.current) framesInputRef.current.value = '';
    setLoading(true);
    setTimeout(async () => {
      try {
        const { items, warnings } = await buildItemsFromEntries(fileListToEntries(fileArray));
        await props.onAddMedia?.(items);
        if (warnings.length > 0) {
          alert(warnings.join('\n'));
        }
      } catch (error) {
        console.error('Erro ao adicionar pasta:', error);
        alert('Erro ao adicionar pasta:\n' + error.message);
      } finally {
        setLoading(false);
      }
    }, 80);
  }

  const drawer = (
    <Box onClick={(e) => { if (e.target.closest('.dark-mode-toggle')) return; handleDrawerToggle(); }} sx={{ textAlign: 'center' }}>
      <Typography variant="h6" sx={{ my: 2 }}>
        <Image src={logo} width={55} alt='logo' />
      </Typography>
      <Divider />
      <List>
        {isProjectOpen && (
          <>
            <ListItem disablePadding>
              <ListItemButton onClick={triggerAddVideos}>
                <ListItemIcon sx={{ minWidth: 36 }}><VideoCall fontSize="small" /></ListItemIcon>
                <ListItemText primary="Adicionar Vídeos" />
              </ListItemButton>
            </ListItem>
            <ListItem disablePadding>
              <ListItemButton onClick={triggerAddFrames}>
                <ListItemIcon sx={{ minWidth: 36 }}><CreateNewFolder fontSize="small" /></ListItemIcon>
                <ListItemText primary="Adicionar Frames" />
              </ListItemButton>
            </ListItem>
          </>
        )}
        <ListItem disablePadding>
          <ListItemButton className="dark-mode-toggle" sx={{ justifyContent: 'center', gap: 1 }} onClick={props.onToggleDarkMode}>
            <LightMode fontSize="small" />
            <Switch checked={!!props.darkMode} size="small" onChange={props.onToggleDarkMode} onClick={e => e.stopPropagation()} />
            <DarkMode fontSize="small" />
          </ListItemButton>
        </ListItem>
      </List>
    </Box>
  );

  const container = muiWindow !== undefined ? () => muiWindow().document.body : undefined;

  return (
    <>
      <Box sx={{ display: 'flex' }}>
        <CssBaseline />
        <AppBar component="nav" position='static' sx={{ backgroundColor: '#22423A' }}>
          <Toolbar>
            <IconButton
              color="inherit"
              aria-label="open drawer"
              edge="start"
              onClick={handleDrawerToggle}
              sx={{ mr: 2, display: { sm: 'none' } }}
            >
              <MenuIcon />
            </IconButton>
            <Box sx={{ display: 'flex', alignItems: 'center', flexGrow: 1, gap: 3 }}>
              <Image src={logo} width={55} alt='logo' />
              <Box display='flex' flexDirection='column' justifyContent={'flex-start'} alignItems={'flex-start'}>
                <Typography variant="h2" fontSize={18} fontWeight={'bold'}>
                  Contador de Veículos
                </Typography>
                <Typography variant="h4" fontSize={12} fontWeight={500} letterSpacing={0.5}>
                  Gnoatto Botoni
                </Typography>
              </Box>
            </Box>

            {/* Desktop nav */}
            <Box sx={{ display: { xs: 'none', sm: 'flex' }, alignItems: 'center', gap: 1.5 }}>
              {isProjectOpen && (
                <>
                  <Button
                    sx={{ color: '#fff', borderColor: 'rgba(255,255,255,0.45)', textTransform: 'none', fontWeight: 600 }}
                    variant="outlined"
                    size="small"
                    startIcon={<AddCircleOutline />}
                    onClick={(e) => setMenuAnchorEl(e.currentTarget)}
                  >
                    Adicionar Vídeos / Frames
                  </Button>
                  <Menu
                    anchorEl={menuAnchorEl}
                    open={Boolean(menuAnchorEl)}
                    onClose={handleCloseMenu}
                  >
                    <MenuItem onClick={triggerAddVideos}>
                      <ListItemIcon><VideoCall fontSize="small" /></ListItemIcon>
                      <ListItemText>Adicionar Vídeos</ListItemText>
                    </MenuItem>
                    <MenuItem onClick={triggerAddFrames}>
                      <ListItemIcon><CreateNewFolder fontSize="small" /></ListItemIcon>
                      <ListItemText>Adicionar Pasta (Vídeos / Frames)</ListItemText>
                    </MenuItem>
                  </Menu>
                </>
              )}
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                <LightMode sx={{ color: '#fff', fontSize: 18, opacity: 0.85 }} />
                <Switch
                  checked={!!props.darkMode}
                  onChange={props.onToggleDarkMode}
                  size="small"
                  sx={{ '& .MuiSwitch-track': { backgroundColor: 'rgba(255,255,255,0.35)' } }}
                />
                <DarkMode sx={{ color: '#fff', fontSize: 18, opacity: 0.85 }} />
              </Box>
            </Box>

            {/* Inputs ocultos para adicionar vídeos / frames ao projeto ativo */}
            <input
              ref={videoInputRef}
              type="file"
              accept="video/*"
              multiple
              style={{ display: 'none' }}
              onChange={handleVideosUpload}
            />
            <input
              ref={framesInputRef}
              type="file"
              webkitdirectory=""
              multiple
              style={{ display: 'none' }}
              onChange={handleFramesUpload}
            />
          </Toolbar>
        </AppBar>
        <nav>
          <Drawer
            container={container}
            variant="temporary"
            open={mobileOpen}
            onClose={handleDrawerToggle}
            ModalProps={{ keepMounted: true }}
            sx={{
              display: { xs: 'block', sm: 'none' },
              '& .MuiDrawer-paper': { boxSizing: 'border-box', width: drawerWidth },
            }}
          >
            {drawer}
          </Drawer>
        </nav>
      </Box>
      <FullScreenSpinner open={loading} />
    </>
  );
}

MainHeader.propTypes = {
  window: PropTypes.func,
};

export default MainHeader;
