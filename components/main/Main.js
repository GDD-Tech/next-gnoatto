'use client'
import { useState, useMemo, useEffect, useCallback } from "react";
import MainHeader from "@/components/main-header/MainHeader";
import ImageLoader from "@/components/video-player/ImageLoader";
import Mp4Player from "@/components/video-player/Mp4Player";
import ProjectNavigation from "@/components/project-navigation/ProjectNavigation";
import StartGuide from "@/components/main/StartGuide";
import ProjectCompletionScreen from "@/components/main/ProjectCompletionScreen";
import ResumeProject from "@/components/main/ResumeProject";
import { Box, CircularProgress } from '@mui/material';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import { initVehicleStore, getVehicles, clearVehicles } from "@/utils/vehicleStore";
import {
    loadActiveProject,
    saveActiveProjectMeta,
    updateProjectProgress,
    clearActiveProject,
    purgeLegacyMedia,
} from "@/utils/projectStore";
import { mergeProjectItems } from "@/utils/projectReader";

export default function Main() {
    const [darkMode, setDarkMode] = useState(false);
    const [storeReady, setStoreReady] = useState(false);

    const [projectData, setProjectData] = useState(null);
    const [currentFolderIndex, setCurrentFolderIndex] = useState(0);
    const [continueFromLast, setContinueFromLast] = useState(false);
    const [savedFrameIndex, setSavedFrameIndex] = useState(0);
    const [savedVideoTime, setSavedVideoTime] = useState(0);
    const [loadVersion, setLoadVersion] = useState(0);
    const [showCompletionScreen, setShowCompletionScreen] = useState(false);
    // Ao retomar, vídeos/frames não ficam salvos no navegador: o usuário seleciona a pasta de novo.
    const [needsMediaRelink, setNeedsMediaRelink] = useState(false);

    // Carrega contagem (vehicleStore) e projeto em andamento (projectStore) antes de renderizar
    useEffect(() => {
        let active = true;
        (async () => {
            await initVehicleStore();
            // Versões antigas copiavam vídeos/frames para o IndexedDB: libera esse espaço.
            purgeLegacyMedia();
            const savedProject = await loadActiveProject();
            if (!active) return;

            if (savedProject && savedProject.folders.length > 0) {
                const vehicles = getVehicles();
                const lastVehicleWithFile = [...vehicles].reverse().find(v => v.fileName);
                const targetName = savedProject.activeItemName
                    || lastVehicleWithFile?.fileName
                    || (typeof window !== 'undefined' ? localStorage.getItem('currentFileName') : null);

                let targetIndex = 0;
                if (targetName) {
                    const matched = savedProject.folders.findIndex(
                        f => f.name === targetName || f.displayName === targetName
                    );
                    if (matched !== -1) targetIndex = matched;
                }

                const activeFolder = savedProject.folders[targetIndex];
                if (typeof window !== 'undefined') {
                    if (savedProject.serviceTitle) localStorage.setItem('serviceTitle', savedProject.serviceTitle);
                    if (savedProject.leftDirection) localStorage.setItem('leftDirection', savedProject.leftDirection);
                    if (savedProject.rightDirection) localStorage.setItem('rightDirection', savedProject.rightDirection);
                    localStorage.setItem('currentFileName', (activeFolder?.displayName || activeFolder?.name) ?? '');
                }

                setProjectData(savedProject);
                setCurrentFolderIndex(targetIndex);
                setSavedFrameIndex(savedProject.activeFrameIndex ?? 0);
                setSavedVideoTime(savedProject.activeVideoTime ?? 0);
                setContinueFromLast(true);
                setNeedsMediaRelink(true);
            }
        })().finally(() => {
            if (active) setStoreReady(true);
        });
        return () => { active = false; };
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

    const completedItems = useMemo(
        () => projectData?.folders.map(f => f.displayName || f.name) ?? [],
        [projectData]
    );

    const isProjectMode = Boolean(projectData);
    const currentFolder = isProjectMode ? projectData.folders[currentFolderIndex] : null;
    const effectiveMode = currentFolder?.type === 'video' ? 'mp4' : 'zip';
    const effectiveFileName = currentFolder?.displayName || currentFolder?.name || '';

    // Depende só dos valores (não do objeto projectData) para não reaplicar a config nos players
    // quando apenas a mídia dos itens muda (ex.: ao reassociar a pasta na retomada).
    const cfgTitle = projectData?.serviceTitle;
    const cfgLeft = projectData?.leftDirection;
    const cfgRight = projectData?.rightDirection;
    const cfgStart = currentFolder?.startDateTime ?? null;
    const projectConfig = useMemo(() => {
        if (!isProjectMode) return null;
        return {
            serviceTitle: cfgTitle,
            leftDirection: cfgLeft,
            rightDirection: cfgRight,
            startDateTime: cfgStart,
        };
    }, [isProjectMode, cfgTitle, cfgLeft, cfgRight, cfgStart]);

    async function handleCreateProject(newProject) {
        const fullProject = {
            ...newProject,
            folders: newProject.folders,
            activeItemName: newProject.folders[0]?.name || '',
            activeFrameIndex: 0,
            activeVideoTime: 0,
        };

        await saveActiveProjectMeta(fullProject, {
            activeItemName: fullProject.activeItemName,
            activeFrameIndex: 0,
            activeVideoTime: 0,
        });

        if (typeof window !== 'undefined') {
            localStorage.setItem('serviceTitle', fullProject.serviceTitle);
            localStorage.setItem('leftDirection', fullProject.leftDirection);
            localStorage.setItem('rightDirection', fullProject.rightDirection);
            localStorage.setItem('currentFileName', (newProject.folders[0]?.displayName || newProject.folders[0]?.name) ?? '');
        }

        setProjectData(fullProject);
        setCurrentFolderIndex(0);
        setSavedFrameIndex(0);
        setSavedVideoTime(0);
        setContinueFromLast(false);
        setNeedsMediaRelink(false);
        setLoadVersion(v => v + 1);
    }

    /** Reassocia os arquivos selecionados na retomada aos itens salvos (pelo nome). */
    function handleRelinkMedia(foundByName) {
        const curFolder = projectData?.folders?.[currentFolderIndex];
        let nextIndex = currentFolderIndex;
        if (curFolder && !foundByName[curFolder.name]) {
            const firstLinked = projectData.folders.findIndex((f) => Boolean(foundByName[f.name]));
            if (firstLinked !== -1) nextIndex = firstLinked;
        }

        setProjectData((prev) => prev && {
            ...prev,
            folders: prev.folders.map((f) => {
                const found = foundByName[f.name];
                if (!found) return f;
                return f.type === 'video'
                    ? { ...f, videoFile: found.videoFile }
                    : { ...f, images: found.images };
            }),
        });

        if (nextIndex !== currentFolderIndex && projectData?.folders?.[nextIndex]) {
            const targetFolder = projectData.folders[nextIndex];
            const targetDisplay = targetFolder.displayName || targetFolder.name || '';
            setCurrentFolderIndex(nextIndex);
            setSavedFrameIndex(0);
            setSavedVideoTime(0);
            if (typeof window !== 'undefined') {
                localStorage.setItem('currentFileName', targetDisplay);
            }
            updateProjectProgress({
                activeItemName: targetFolder.name,
                activeFrameIndex: 0,
                activeVideoTime: 0,
            });
        }

        setNeedsMediaRelink(false);
        setLoadVersion(v => v + 1);
    }

    async function handleAddMedia(newItems) {
        if (!projectData || !newItems || newItems.length === 0) return;

        const currentName = projectData.folders[currentFolderIndex]?.name;
        const mergedFolders = mergeProjectItems(projectData.folders, newItems);
        const nextIndex = currentName
            ? Math.max(0, mergedFolders.findIndex(f => f.name === currentName))
            : 0;

        const updatedProject = {
            ...projectData,
            folders: mergedFolders,
            activeItemName: mergedFolders[nextIndex]?.name || '',
        };

        await saveActiveProjectMeta(updatedProject, {
            activeItemName: updatedProject.activeItemName,
        });

        setProjectData(updatedProject);
        setCurrentFolderIndex(nextIndex);
    }

    const switchToFolder = useCallback((targetIndex) => {
        if (!projectData) return;
        if (targetIndex < 0 || targetIndex >= projectData.folders.length) return;
        if (targetIndex === currentFolderIndex) return;

        const targetFolder = projectData.folders[targetIndex];
        const targetDisplay = targetFolder?.displayName || targetFolder?.name || '';
        const vehicles = getVehicles();
        const hasHistoryForFolder = vehicles.some(
            v => v.fileName === targetDisplay || v.fileName === targetFolder?.name
        );

        setCurrentFolderIndex(targetIndex);
        setSavedFrameIndex(0);
        setSavedVideoTime(0);
        setContinueFromLast(hasHistoryForFolder);
        setLoadVersion(v => v + 1);

        if (typeof window !== 'undefined') {
            localStorage.setItem('currentFileName', targetDisplay);
        }
        updateProjectProgress({
            activeItemName: targetFolder.name,
            activeFrameIndex: 0,
            activeVideoTime: 0,
        });
    }, [projectData, currentFolderIndex]);

    const handleProjectNextFolder = useCallback(() => {
        if (!projectData) return;
        if (currentFolderIndex < projectData.folders.length - 1) {
            switchToFolder(currentFolderIndex + 1);
        }
    }, [projectData, currentFolderIndex, switchToFolder]);

    const handleProjectPrevFolder = useCallback(() => {
        if (!projectData) return;
        if (currentFolderIndex > 0) {
            switchToFolder(currentFolderIndex - 1);
        }
    }, [projectData, currentFolderIndex, switchToFolder]);

    const handleFrameIndexChange = useCallback((frameIndex) => {
        updateProjectProgress({ activeFrameIndex: frameIndex });
    }, []);

    const handleVideoTimeChange = useCallback((videoTime) => {
        updateProjectProgress({ activeVideoTime: videoTime });
    }, []);

    const handleReattachVideo = useCallback((itemName, file) => {
        if (!file || !itemName) return;
        setProjectData((prev) => prev && {
            ...prev,
            folders: prev.folders.map((f) => (f.name === itemName ? { ...f, videoFile: file } : f)),
        });
    }, []);

    const handleReattachFrames = useCallback((itemName, images) => {
        if (!images || !itemName) return;
        setProjectData((prev) => prev && {
            ...prev,
            folders: prev.folders.map((f) => (f.name === itemName ? { ...f, images } : f)),
        });
    }, []);

    const handleServiceCompleted = useCallback(async () => {
        await clearActiveProject();
        setShowCompletionScreen(true);
    }, []);

    /** Descarta o serviço em andamento (contagem + projeto) e volta para a criação de um novo. */
    async function handleStartNewService() {
        await clearVehicles();
        await clearActiveProject();
        if (typeof window !== 'undefined') {
            ['serviceTitle', 'leftDirection', 'rightDirection', 'currentFileName'].forEach((k) => localStorage.removeItem(k));
        }
        setNeedsMediaRelink(false);
        handleCompletionDone();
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
        setSavedFrameIndex(0);
        setSavedVideoTime(0);
        setContinueFromLast(false);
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
                isProjectOpen={isProjectMode && !needsMediaRelink}
                onAddMedia={handleAddMedia}
                darkMode={darkMode}
                onToggleDarkMode={toggleDarkMode}
            />

            {!isProjectMode ? (
                <StartGuide onCreateProject={handleCreateProject} />
            ) : needsMediaRelink ? (
                <ResumeProject
                    project={projectData}
                    activeItemIndex={currentFolderIndex}
                    onRelink={handleRelinkMedia}
                    onStartNewService={handleStartNewService}
                />
            ) : (
                <>
                    <ProjectNavigation
                        folders={projectData.folders}
                        currentIndex={currentFolderIndex}
                        onPrev={handleProjectPrevFolder}
                        onNext={handleProjectNextFolder}
                        onSelectFolder={switchToFolder}
                    />

                    {effectiveMode === 'zip' ? (
                        <ImageLoader
                            key={currentFolder.name}
                            itemName={currentFolder.name}
                            loadedRecords={currentFolder?.records ?? []}
                            loadedImages={currentFolder?.images ?? {}}
                            fileName={effectiveFileName}
                            continueFromLast={continueFromLast}
                            savedFrameIndex={savedFrameIndex}
                            onFrameIndexChange={handleFrameIndexChange}
                            onReattachFrames={handleReattachFrames}
                            loadVersion={loadVersion}
                            projectConfig={projectConfig}
                            projectFolders={projectData.folders}
                            onFolderEnd={handleProjectNextFolder}
                            completedItems={completedItems}
                            onServiceCompleted={handleServiceCompleted}
                        />
                    ) : (
                        <Mp4Player
                            key={currentFolder.name}
                            itemName={currentFolder.name}
                            videoFile={currentFolder?.videoFile ?? null}
                            fileName={effectiveFileName}
                            continueFromLast={continueFromLast}
                            savedVideoTime={savedVideoTime}
                            onVideoTimeChange={handleVideoTimeChange}
                            onReattachVideo={handleReattachVideo}
                            projectConfig={projectConfig}
                            projectFolders={projectData.folders}
                            onFolderEnd={handleProjectNextFolder}
                            completedItems={completedItems}
                            onServiceCompleted={handleServiceCompleted}
                        />
                    )}
                </>
            )}
        </ThemeProvider>
    );
}
