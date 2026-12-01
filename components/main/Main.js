'use client'
import { useState, useMemo, useEffect } from "react";
import MainHeader from "@/components/main-header/MainHeader";
import ImageLoader from "@/components/video-player/ImageLoader";
import Mp4Player from "@/components/video-player/Mp4Player";
import ProjectNavigation from "@/components/project-navigation/ProjectNavigation";
import StartGuide from "@/components/main/StartGuide";
import ProjectCompletionScreen from "@/components/main/ProjectCompletionScreen";
import { Dialog, DialogTitle, DialogContent, DialogActions, Button, Typography, Box, CircularProgress } from '@mui/material';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import { initVehicleStore, getVehicles, hasVehicles, clearVehicles } from "@/utils/vehicleStore";

export default function Main() {
    const [darkMode, setDarkMode] = useState(false);
    const [storeReady, setStoreReady] = useState(false);

    // Carrega a contagem salva (IndexedDB) antes de renderizar os players
    useEffect(() => {
        initVehicleStore().finally(() => setStoreReady(true));
    }, []);

    useEffect(() => {
        const saved = localStorage.getItem('darkMode');
        if (saved === 'true') setDarkMode(true);
    }, []);

    const toggleDarkMode = () => {
        setDarkMode(prev => {
            const next = !prev;
            localStorage.setItem('darkMode', String(next));
            return next;
        });
    };

    const theme = useMemo(() => createTheme({
        palette: {
            mode: darkMode ? 'dark' : 'light',
            primary: { main: darkMode ? '#4a9d84' : '#22423A' },
        },
    }), [darkMode]);

    const [projectData, setProjectData] = useState(null);
    const [currentFolderIndex, setCurrentFolderIndex] = useState(0);
    const [pendingProjectData, setPendingProjectData] = useState(null);
    const [showConfirmDialog, setShowConfirmDialog] = useState(false);
    const [clearVehiclesFlag, setClearVehiclesFlag] = useState(0);
    const [continueFromLast, setContinueFromLast] = useState(false);
    const [projectSessionId, setProjectSessionId] = useState(0);
    const [loadVersion, setLoadVersion] = useState(0);
    const [showCompletionScreen, setShowCompletionScreen] = useState(false);

    // Revoga eventuais blob URLs em string ao trocar de projeto ou desmontar
    useEffect(() => {
        return () => {
            if (projectData) {
                projectData.folders.forEach(folder => {
                    Object.values(folder.images ?? {}).forEach(entry => {
                        if (typeof entry === 'string' && entry.startsWith('blob:')) {
                            try { URL.revokeObjectURL(entry); } catch (_) { /* noop */ }
                        }
                    });
                });
            }
        };
    }, [projectData]);

    const completedItems = useMemo(
        () => projectData?.folders.map(f => f.displayName || f.name) ?? [],
        [projectData]
    );

    const isProjectMode = Boolean(projectData);
    const currentFolder = isProjectMode ? projectData.folders[currentFolderIndex] : null;
    const effectiveMode = currentFolder?.type === 'video' ? 'mp4' : 'zip';
    const effectiveFileName = currentFolder?.displayName || currentFolder?.name || '';

    const projectConfig = useMemo(() => {
        if (!isProjectMode || !projectData) return null;
        return {
            serviceTitle: projectData.serviceTitle,
            leftDirection: projectData.leftDirection,
            rightDirection: projectData.rightDirection,
            startDateTime: currentFolder?.startDateTime ?? null,
        };
    }, [isProjectMode, projectData, currentFolder]);

    function loadProjectData(data) {
        if (typeof window === 'undefined') return;
        if (hasVehicles()) {
            setPendingProjectData(data);
            setShowConfirmDialog(true);
        } else {
            applyProjectData(data);
        }
    }

    function applyProjectData(data, shouldContinue = false) {
        let targetIndex = 0;

        if (shouldContinue && data?.folders?.length > 0) {
            const vehicles = getVehicles();
            const lastVehicleWithFile = [...vehicles].reverse().find(v => v.fileName);
            const targetName = lastVehicleWithFile?.fileName || (typeof window !== 'undefined' ? localStorage.getItem('currentFileName') : null);
            if (targetName) {
                const matchedIndex = data.folders.findIndex(
                    f => f.displayName === targetName || f.name === targetName
                );
                if (matchedIndex !== -1) {
                    targetIndex = matchedIndex;
                }
            }
        }

        const activeFolder = data.folders[targetIndex];
        if (typeof window !== 'undefined') {
            localStorage.setItem('serviceTitle', data.serviceTitle);
            localStorage.setItem('leftDirection', data.leftDirection);
            localStorage.setItem('rightDirection', data.rightDirection);
            localStorage.setItem('currentFileName', (activeFolder?.displayName || activeFolder?.name) ?? '');
        }
        setProjectData(data);
        setCurrentFolderIndex(targetIndex);
        setContinueFromLast(shouldContinue);
        setProjectSessionId(s => s + 1);
        setLoadVersion(v => v + 1);
    }

    function handleProjectNextFolder() {
        if (!projectData) return;
        if (currentFolderIndex < projectData.folders.length - 1) {
            const nextIndex = currentFolderIndex + 1;
            setCurrentFolderIndex(nextIndex);
            setContinueFromLast(false);
            if (typeof window !== 'undefined') {
                const nextFolder = projectData.folders[nextIndex];
                localStorage.setItem('currentFileName', (nextFolder?.displayName || nextFolder?.name) ?? '');
            }
            setLoadVersion(v => v + 1);
        }
    }

    function handleProjectPrevFolder() {
        if (!projectData) return;
        if (currentFolderIndex > 0) {
            const prevIndex = currentFolderIndex - 1;
            setCurrentFolderIndex(prevIndex);
            setContinueFromLast(false);
            if (typeof window !== 'undefined') {
                const prevFolder = projectData.folders[prevIndex];
                localStorage.setItem('currentFileName', (prevFolder?.displayName || prevFolder?.name) ?? '');
            }
            setLoadVersion(v => v + 1);
        }
    }

    function handleConfirmDeleteAndLoad() {
        if (typeof window === 'undefined') return;
        clearVehicles();
        localStorage.removeItem('currentFileName');
        setClearVehiclesFlag(prev => prev + 1);
        if (pendingProjectData) {
            applyProjectData(pendingProjectData, false);
        }
        setShowConfirmDialog(false);
        setPendingProjectData(null);
    }

    function handleKeepDataAndLoad() {
        if (pendingProjectData) {
            applyProjectData(pendingProjectData, true);
        }
        setShowConfirmDialog(false);
        setPendingProjectData(null);
    }

    function handleCancelLoad() {
        setShowConfirmDialog(false);
        setPendingProjectData(null);
    }

    function handleServiceCompleted() {
        setShowCompletionScreen(true);
    }

    function handleCompletionDone() {
        if (typeof window !== 'undefined') {
            for (let i = localStorage.length - 1; i >= 0; i--) {
                const key = localStorage.key(i);
                if (key && key.startsWith('startDateTime_')) {
                    localStorage.removeItem(key);
                }
            }
        }
        setShowCompletionScreen(false);
        setProjectData(null);
        setCurrentFolderIndex(0);
    }

    if (!storeReady) {
        return (
            <ThemeProvider theme={theme}>
                <CssBaseline />
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh' }}>
                    <CircularProgress />
                </Box>
            </ThemeProvider>
        );
    }

    return (
        <ThemeProvider theme={theme}>
            <CssBaseline />

            {showCompletionScreen && (
                <ProjectCompletionScreen onNewProject={handleCompletionDone} />
            )}
            <MainHeader
                onLoadProject={loadProjectData}
                darkMode={darkMode}
                onToggleDarkMode={toggleDarkMode}
            />

            {!isProjectMode ? (
                <StartGuide onLoadProject={loadProjectData} />
            ) : (
                <>
                    <ProjectNavigation
                        folders={projectData.folders}
                        currentIndex={currentFolderIndex}
                        onPrev={handleProjectPrevFolder}
                        onNext={handleProjectNextFolder}
                    />

                    {effectiveMode === 'zip' ? (
                        <ImageLoader
                            key={`project-${projectSessionId}-folder-${currentFolderIndex}`}
                            loadedRecords={currentFolder?.records ?? []}
                            loadedImages={currentFolder?.images ?? {}}
                            clearVehiclesFlag={clearVehiclesFlag}
                            fileName={effectiveFileName}
                            continueFromLast={continueFromLast}
                            loadVersion={loadVersion}
                            projectConfig={projectConfig}
                            projectFolders={projectData.folders}
                            onFolderEnd={handleProjectNextFolder}
                            completedItems={completedItems}
                            onServiceCompleted={handleServiceCompleted}
                        />
                    ) : (
                        <Mp4Player
                            key={`project-${projectSessionId}-folder-${currentFolderIndex}`}
                            videoFile={currentFolder?.videoFile ?? null}
                            fileName={effectiveFileName}
                            clearVehiclesFlag={clearVehiclesFlag}
                            continueFromLast={continueFromLast}
                            projectConfig={projectConfig}
                            projectFolders={projectData.folders}
                            onFolderEnd={handleProjectNextFolder}
                            completedItems={completedItems}
                            onServiceCompleted={handleServiceCompleted}
                        />
                    )}
                </>
            )}

            {/* Confirmation Dialog — project import when records already exist */}
            <Dialog open={showConfirmDialog} onClose={handleCancelLoad}>
                <DialogTitle>Importar Novo Projeto</DialogTitle>
                <DialogContent>
                    <Typography>
                        Você está importando um novo projeto. Existem registros de contagem salvos no sistema.
                    </Typography>
                    <Typography sx={{ mt: 2 }}>
                        Deseja deletar os registros existentes ou mantê-los junto com o novo projeto?
                    </Typography>
                </DialogContent>
                <DialogActions>
                    <Button onClick={handleCancelLoad} color="inherit" size="small" sx={{ fontSize: '0.75rem' }}>
                        Cancelar
                    </Button>
                    <Button onClick={handleConfirmDeleteAndLoad} variant="contained" color="error" size="small" sx={{ fontSize: '0.75rem' }}>
                        Deletar Registros
                    </Button>
                    <Button onClick={handleKeepDataAndLoad} variant="contained" color="primary" size="small" sx={{ fontSize: '0.75rem' }}>
                        Manter Contagem
                    </Button>
                </DialogActions>
            </Dialog>
        </ThemeProvider>
    );
}
