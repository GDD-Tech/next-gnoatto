'use client'
import { Box, Button, Chip, Typography, useTheme } from '@mui/material';
import { NavigateBefore, NavigateNext } from '@mui/icons-material';

export default function ProjectNavigation({ folders, currentIndex, onPrev, onNext, onSelectFolder }) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  if (!folders || folders.length === 0) return null;

  const accentColor = isDark ? '#4a9d84' : '#22423A';
  const borderColor = isDark ? '#2c4f44' : '#c8e0d8';

  return (
    <Box sx={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      px: 2,
      py: 0.75,
      backgroundColor: isDark ? '#162621' : '#f0f7f4',
      borderBottom: `1px solid ${borderColor}`,
      gap: 1.5,
      flexWrap: 'wrap',
    }}>
      <Button
        variant="outlined"
        size="small"
        onClick={onPrev}
        disabled={currentIndex === 0}
        sx={{ borderColor: accentColor, color: accentColor, minWidth: 0, px: 1 }}
      >
        <NavigateBefore fontSize="small" />
      </Button>

      <Typography variant="body2" fontWeight="bold" color={accentColor} sx={{ whiteSpace: 'nowrap' }}>
        {currentIndex + 1} / {folders.length}
      </Typography>

      <Box sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 0.75,
        overflowX: 'auto',
        maxWidth: { xs: '55vw', sm: '65vw', md: '75vw', lg: 'auto' },
        whiteSpace: 'nowrap',
        py: 0.5,
        '&::-webkit-scrollbar': { display: 'none' },
        'scrollbarWidth': 'none',
      }}>
        {folders.map((folder, i) => (
          <Chip
            key={folder.name}
            label={folder.displayName || folder.name}
            size="small"
            onClick={typeof onSelectFolder === 'function' ? () => onSelectFolder(i) : undefined}
            sx={i === currentIndex ? {
              backgroundColor: accentColor,
              color: '#fff',
              fontWeight: 'bold',
              cursor: 'default',
            } : {
              backgroundColor: isDark ? '#1f2926' : '#fff',
              color: isDark ? '#cbd5d2' : '#555',
              border: `1px solid ${borderColor}`,
              cursor: typeof onSelectFolder === 'function' ? 'pointer' : 'default',
              opacity: 0.85,
              '&:hover': typeof onSelectFolder === 'function' ? { opacity: 1 } : undefined,
            }}
          />
        ))}
      </Box>

      <Button
        variant="outlined"
        size="small"
        onClick={onNext}
        disabled={currentIndex === folders.length - 1}
        sx={{ borderColor: accentColor, color: accentColor, minWidth: 0, px: 1 }}
      >
        <NavigateNext fontSize="small" />
      </Button>
    </Box>
  );
}
