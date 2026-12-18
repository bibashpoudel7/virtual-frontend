'use client';
import { Icon } from '@iconify/react';
import React, { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { ChevronLeft, ChevronRight, Play, Pencil, Volume2, VolumeX, Maximize, Minimize, Settings, X, Share2, Search, Loader2 } from 'lucide-react';
import CubeMapViewer, { sceneTileUrl } from './CubeMapViewer';
import TargetSceneSelect from './TargetSceneSelect';
import OverlayEditor from '../overlays/OverlayEditor';
import { Tour, Scene, Hotspot, Overlay, PlayTour, PlayTourScene } from '@/types/tour';
import { createCameraPathPlayer, CameraPoint } from '@/lib/camera-path';
import PlayTourEditor from '../tours/PlayTourEditor';
import PlayTourOverlay from '../tours/PlayTourOverlay';

const R2_PUBLIC_URL = process.env.NEXT_PUBLIC_R2_PUBLIC_URL || 'https://tour.thenimto.com';
import { HotspotsAPI } from '@/lib/api/hotspots';
import { tourService } from '@/services/tourService';
import { getSceneThumbnail } from '@/lib/scene-thumbnail';

// Simple debounce utility with cancel method
function debounce<T extends (...args: any[]) => any>(
  func: T,
  wait: number
): ((...args: Parameters<T>) => void) & { cancel: () => void } {
  let timeout: NodeJS.Timeout;

  const debounced = (...args: Parameters<T>) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), wait);
  };

  debounced.cancel = () => {
    clearTimeout(timeout);
  };

  return debounced;
}

// Progress bar component for fullscreen mode
const ProgressBar = React.memo(({
  scenes,
  currentSceneIndex,
  isAutoplay,
  isTransitioning,
  onSceneChange,
  isOverlayModalOpen = false,
  segmentDuration = 12000,
  forcedProgress = 0,
  restartTrigger
}: {
  scenes: any[];
  currentSceneIndex: number;
  isAutoplay: boolean;
  isTransitioning: boolean;
  onSceneChange: (index: number) => void;
  isOverlayModalOpen?: boolean;
  segmentDuration?: number;
  forcedProgress?: number;
  restartTrigger?: number;
}) => {
  const progressBarRef = useRef<HTMLDivElement>(null);
  const animationRef = useRef<number | undefined>(undefined);
  const startTimeRef = useRef<number>(0);
  const pausedProgressRef = useRef<number>(forcedProgress || 0);
  const lastSceneIndexRef = useRef<number>(currentSceneIndex);
  const prevRestartTriggerRef = useRef<number>(restartTrigger || 0);

  // Sync with forced progress from parent
  useEffect(() => {
    if (forcedProgress > 0 && !isAutoplay) {
      pausedProgressRef.current = forcedProgress;
    }
  }, [forcedProgress, isAutoplay]);

  useEffect(() => {
    if (lastSceneIndexRef.current !== currentSceneIndex || (restartTrigger !== undefined && prevRestartTriggerRef.current !== restartTrigger)) {
      pausedProgressRef.current = 0;
      lastSceneIndexRef.current = currentSceneIndex;
      if (restartTrigger !== undefined) {
        prevRestartTriggerRef.current = restartTrigger;
        startTimeRef.current = Date.now(); // Reset start time for immediate restart
      }
    }

    if (isTransitioning || scenes.length <= 1) {
      return;
    }

    if (isAutoplay && !isOverlayModalOpen) {
      // If we have a forced progress (from parent resume), use it to calculate start time
      // But only if we are just starting (current local progress matches forced)
      // or if pausedProgressRef was set by the effect above
      startTimeRef.current = Date.now() - (pausedProgressRef.current * segmentDuration);

      const updateProgress = () => {
        if (!progressBarRef.current || isTransitioning) return;

        const elapsed = Date.now() - startTimeRef.current;
        const progress = Math.min(1, elapsed / segmentDuration);

        pausedProgressRef.current = progress;

        const currentProgressBar = progressBarRef.current.querySelector(`[data-scene-index="${currentSceneIndex}"] .progress-fill`) as HTMLElement;
        if (currentProgressBar) {
          currentProgressBar.style.width = `${progress * 100}%`;
        }

        if (progress < 1 && isAutoplay && !isOverlayModalOpen) {
          animationRef.current = requestAnimationFrame(updateProgress);
        }
      };

      animationRef.current = requestAnimationFrame(updateProgress);
    } else {
      if (progressBarRef.current) {
        const currentProgressBar = progressBarRef.current.querySelector(`[data-scene-index="${currentSceneIndex}"] .progress-fill`) as HTMLElement;
        if (currentProgressBar) {
          currentProgressBar.style.width = `${pausedProgressRef.current * 100}%`;
        }
      }
    }

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [isAutoplay, isTransitioning, currentSceneIndex, scenes.length, isOverlayModalOpen, segmentDuration, forcedProgress, restartTrigger]);

  if (scenes.length <= 1) return null;

  return (
    <div className="absolute bottom-0 left-0 right-0 p-4 z-[60] pointer-events-auto" ref={progressBarRef}>
      <div className="flex gap-1 w-full h-1">
        {scenes.map((scene, index) => {
          const isCompleted = index < currentSceneIndex;
          const isCurrent = index === currentSceneIndex;

          return (
            <div
              key={scene.id}
              className="flex-1 relative group"
              data-scene-index={index}
            >
              <div className="w-full h-1 bg-white/40 rounded-full overflow-hidden">
                <div
                  className={`progress-fill h-full bg-red-500 transition-none ${(!isCurrent && !isCompleted) ? 'w-0' : ''} ${isCompleted ? 'w-full' : ''}`}
                  style={isCurrent ? { width: '0%' } : {}}
                />
              </div>
              <button
                onClick={() => onSceneChange(index)}
                className="absolute inset-0 -top-2 -bottom-2 w-full cursor-pointer z-10"
              />

              {/* Tooltip Content - matches HomeTourViewer style */}
              <div className="absolute bottom-4 left-1/2 transform -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-all duration-300 delay-150 pointer-events-none z-50">
                <div className="bg-black/90 backdrop-blur-sm rounded-lg overflow-hidden shadow-xl border border-white/20">
                  <div className="w-32 h-20 bg-gray-800 relative overflow-hidden">
                    {scene.src_original_url && (
                      <img
                        src={scene.src_original_url}
                        alt={scene.name}
                        className="w-full h-full object-cover"
                      />
                    )}
                    <div className="absolute top-1 right-1 bg-black/60 text-white text-xs px-1.5 py-0.5 rounded">
                      {index + 1}
                    </div>
                  </div>
                  <div className="px-3 py-2 text-white text-xs font-medium">
                    {scene.name || `Scene ${index + 1}`}
                  </div>
                </div>
                <div className="absolute top-full left-1/2 transform -translate-x-1/2 w-0 h-0 border-l-4 border-r-4 border-t-6 border-transparent border-t-black/90"></div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
});

ProgressBar.displayName = 'ProgressBar';

const calculateTransitionOffsets = (direction: string, progress: number) => {
  // Arc: 0 at the start, peak at the midpoint, back to 0 at the end, so the camera lands on the end position
  const curveProgress = Math.sin(Math.PI * progress);
  let yawOffset = 0;
  let pitchOffset = 0;
  let fovOffset = 0;

  switch (direction) {
    case 'up':
      pitchOffset = 20 * curveProgress;   // Arc Up
      fovOffset = -10 * curveProgress;    // Subtle Zoom In
      break;
    case 'down':
      pitchOffset = -20 * curveProgress;  // Arc Down
      fovOffset = 10 * curveProgress;     // Subtle Zoom Out
      break;
    case 'left':
      yawOffset = -25 * curveProgress;    // Arc Left
      break;
    case 'right':
      yawOffset = 25 * curveProgress;     // Arc Right
      break;
    case 'forward':
      fovOffset = -25 * curveProgress;    // Significant Zoom In
      break;
    case 'backward':
      fovOffset = 35 * curveProgress;     // Smooth zoom out (backward movement)
      pitchOffset = -5 * curveProgress;   // Slight downward tilt for natural backward feel
      break;
  }

  return { yawOffset, pitchOffset, fovOffset };
};

interface TourEditorProps {
  tour: Tour;
  scenes: Scene[];
  onTourUpdate?: (updatedTour: Tour) => void;
  currentPage: number;
  totalPages: number;
  totalScenes?: number;
  onPageChange: (page: number) => void;
  loadingMore?: boolean;
}

export default function TourEditor({
  tour,
  scenes,
  onTourUpdate,
  currentPage,
  totalPages,
  totalScenes,
  onPageChange,
  loadingMore
}: TourEditorProps) {
  const [currentSceneId, setCurrentSceneId] = useState(scenes[0]?.id || '');
  const [isFullscreenMode, setIsFullscreenMode] = useState(false);
  const [isSingleStep, setIsSingleStep] = useState(false);
  const [currentSceneIndex, setCurrentSceneIndex] = useState(0);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false); // Disable edit mode by default
  const [hotspots, setHotspots] = useState<Hotspot[]>([]);
  const [overlays, setOverlays] = useState<Overlay[]>([]);
  const [pendingSaves, setPendingSaves] = useState<Set<string>>(new Set()); // Track hotspots with pending saves
  const [showHotspotDialog, setShowHotspotDialog] = useState(false);
  const [showOverlayDialog, setShowOverlayDialog] = useState(false);
  const [pendingHotspot, setPendingHotspot] = useState<{ yaw: number; pitch: number } | null>(null);
  const [pendingOverlay, setPendingOverlay] = useState<{ yaw: number; pitch: number } | null>(null);
  const [selectedTargetScene, setSelectedTargetScene] = useState<string>('');
  const [transitionDirection, setTransitionDirection] = useState<string>('forward'); // Add default direction
  const [isLoading, setIsLoading] = useState(false);
  const [deletingHotspotId, setDeletingHotspotId] = useState<string | null>(null);
  const [deletingOverlayId, setDeletingOverlayId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editPanel, setEditPanel] = useState<'hotspots' | 'overlays' | 'playTours' | null>('hotspots');
  const [currentCamera, setCurrentCamera] = useState({ yaw: 0, pitch: 0, fov: 75 });
  // Placing a new hotspot/overlay: the next click on the panorama sets its position
  const [placing, setPlacing] = useState<'hotspots' | 'overlays' | null>(null);
  const [previewCameraPosition, setPreviewCameraPosition] = useState<{ yaw: number; pitch: number; fov: number } | null>(null);
  const cameraControlRef = useRef<{ setCamera: (yaw: number, pitch: number, fov: number) => void } | null>(null);
  const [hotspotType, setHotspotType] = useState<'navigation' | 'info' | 'link'>('navigation');
  const [infoText, setInfoText] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [isFullscreen,] = useState(false);
  const [isViewerFullscreen, setIsViewerFullscreen] = useState(false);
  const [preloadedScenes, setPreloadedScenes] = useState<Set<string>>(new Set());
  const [showPauseOverlay, setShowPauseOverlay] = useState(false);
  const [isInfoModalOpen, setIsInfoModalOpen] = useState(false);
  const [hasStartedFullscreenPreview, setHasStartedFullscreenPreview] = useState(false);

  // Audio controls state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const autoplayTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [isAudioMuted, setIsAudioMuted] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [isAutoplay, setIsAutoplay] = useState(tour.autoplay_enabled || false);
  const [isClient, setIsClient] = useState(false);
  const [isAudioLoading, setIsAudioLoading] = useState(false);

  // Audio management state
  const [showAudioSettings, setShowAudioSettings] = useState(false);
  const [newAudioUrl, setNewAudioUrl] = useState('');
  const [isUpdatingAudio, setIsUpdatingAudio] = useState(false);

  // Hotspot editing state
  const [editingHotspot, setEditingHotspot] = useState<string | null>(null);
  const [editingPitch, setEditingPitch] = useState<string>('');
  const [editingYaw, setEditingYaw] = useState<string>('');

  // Play Tour state
  const [playTours, setPlayTours] = useState<PlayTour[]>([]);
  const playTourRequestedPageRef = useRef(0);
  const [selectedPlayTourId, setSelectedPlayTourId] = useState<string | null>(null);
  const [currentPlayTourSceneIndex, setCurrentPlayTourSceneIndex] = useState(0);
  const [isPlayingTour, setIsPlayingTour] = useState(false);
  const [hasPlayTourStarted, setHasPlayTourStarted] = useState(false);

  const pauseTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const playTourProgressRef = useRef<number>(0);
  const playTourLastSceneIndexRef = useRef<number>(0);
  const playTourRestartTriggerRef = useRef<number>(0);
  const currentCameraRef = useRef<{ yaw: number; pitch: number; fov: number } | null>(null);
  currentCameraRef.current = currentCamera;
  const currentSceneIndexRef = useRef<number>(currentSceneIndex);
  currentSceneIndexRef.current = currentSceneIndex;
  const currentSceneIdRef = useRef<string>(currentSceneId);
  currentSceneIdRef.current = currentSceneId;
  const [restartTrigger, setRestartTrigger] = useState(0);
  const [isManualSceneChange, setIsManualSceneChange] = useState(false);

  // Reset manual scene change flag after CubeMapViewer processes it
  useEffect(() => {
    if (isManualSceneChange) {
      const timer = setTimeout(() => {
        setIsManualSceneChange(false);
      }, 100); // Small delay to ensure CubeMapViewer processes the flag
      return () => clearTimeout(timer);
    }
  }, [isManualSceneChange]);


  const playTourDisplayScenes = useMemo(() => {
    if (!selectedPlayTourId) return null;
    const selectedTour = playTours.find(t => t.id === selectedPlayTourId);
    if (!selectedTour || !selectedTour.play_tour_scenes) return null;

    return selectedTour.play_tour_scenes.map((ps: any, idx: number) => {
      const scene = scenes.find(s => s.id === ps.scene_id);
      // Construct a compatible scene object for the ProgressBar
      if (!scene) return null;

      return {
        ...scene,
        id: `${ps.id}-${idx}`, // Unique ID for the progress bar key
        originalId: scene.id,
        name: scene.name || 'Tour Step',
        move_duration: createCameraPathPlayer(ps).duration, // full step length incl. start pause and point times
        wait_duration: ps.wait_duration,
        title: ps.title,
        description: ps.description
      };
    }).filter(Boolean) as (Scene & { originalId: string; move_duration?: number; wait_duration?: number; title?: string; description?: string })[];
  }, [selectedPlayTourId, playTours, scenes]);

  const currentScene = scenes.find(s => s.id === currentSceneId) || scenes[0];

  // Sync currentSceneIndex when currentSceneId changes
  useEffect(() => {
    const newIndex = scenes.findIndex(s => s.id === currentSceneId);
    if (newIndex !== -1 && newIndex !== currentSceneIndex) {
      setCurrentSceneIndex(newIndex);
    }
  }, [currentSceneId, scenes, currentSceneIndex]);



  // Memoize filtered hotspots and overlays to prevent re-renders in CubeMapViewer
  // causing performance issues during playback animation
  const currentSceneHotspots = useMemo(() =>
    hotspots.filter(h => h.scene_id === currentSceneId),
    [hotspots, currentSceneId]);

  const currentSceneOverlays = useMemo(() =>
    overlays.filter(o => o.scene_id === currentSceneId),
    [overlays, currentSceneId]);

  // Load hotspots and overlays for all scenes in the tour
  useEffect(() => {
    const loadAllHotspotsAndOverlays = async () => {
      if (!tour.id) return;

      try {
        // Extract hotspots and overlays from the preloaded scenes prop
        // The scenes prop comes from TourDetailsPage which preloads this data via the backend
        const allHotspots: Hotspot[] = scenes.flatMap(scene => scene.hotspots || []);
        const allOverlays: Overlay[] = scenes.flatMap(scene => scene.overlays || []);

        setHotspots(allHotspots);
        setOverlays(allOverlays);
        setError(null);
      } catch (err) {
        console.error('Failed to load hotspots and overlays:', err);
        setError('Failed to load hotspots and overlays');
        setHotspots([]); // Set empty array on error
        setOverlays([]);
      }
    };

    loadAllHotspotsAndOverlays();
  }, [tour.id, scenes]); // Depend on scenes array to reload when scenes change

  // Load Play Tours for this tour
  useEffect(() => {
    const loadPlayTours = async () => {
      if (!tour.id) return;

      try {
        const tours = await tourService.listPlayTours(tour.id);
        setPlayTours(tours);
        // Auto-select the first play tour if available
        if (tours && tours.length > 0) {
          setSelectedPlayTourId(tours[0].id);
          // Auto-select the first scene step of the play tour for the playback index, 
          // but do NOT force a scene change in the viewer immediately.
          if (tours[0].play_tour_scenes && tours[0].play_tour_scenes.length > 0) {
            setCurrentPlayTourSceneIndex(0);
          }
        }
      } catch (err) {
        console.error('Failed to load play tours:', err);
      }
    };

    loadPlayTours();
  }, [tour.id]);

  useEffect(() => {
    playTourRequestedPageRef.current = 0;
  }, [tour.id]);

  // Ensure all scenes needed by Play Tours (and the Play Tours editor) are loaded across pagination
  useEffect(() => {
    if (currentPage >= totalPages || loadingMore) return;
    const loadedIds = new Set(scenes.map(s => s.id));
    const hasMissingPlayTourScene = playTours.some(pt =>
      pt.play_tour_scenes?.some(ps => !loadedIds.has(ps.scene_id))
    );
    if (editPanel !== 'playTours' && !hasMissingPlayTourScene) return;
    const nextPage = currentPage + 1;
    if (playTourRequestedPageRef.current >= nextPage) return;
    playTourRequestedPageRef.current = nextPage;
    onPageChangeRef.current(nextPage);
  }, [editPanel, playTours, scenes, currentPage, totalPages, loadingMore]);

  // Play Tour playback logic
  useEffect(() => {
    if (!isPlayingTour || !selectedPlayTourId) return;

    const selectedTour = playTours.find(t => t.id === selectedPlayTourId);
    if (!selectedTour || !selectedTour.play_tour_scenes || selectedTour.play_tour_scenes.length === 0) {
      setIsPlayingTour(false);
      return;
    }

    if (currentPlayTourSceneIndex >= selectedTour.play_tour_scenes.length) {
      setIsPlayingTour(false);
      // Auto-mute audio when play tour finishes and reset to beginning
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0; // Reset audio to start
        audioRef.current.muted = true;
        setIsAudioMuted(true);
        setIsAudioPlaying(false);
      }
      return;
    }

    const pScene = selectedTour.play_tour_scenes[currentPlayTourSceneIndex];
    const sceneId = pScene.scene_id;
    let animationFrameId: number | null = null;
    let timeoutId: NodeJS.Timeout | null = null;
    let isCleanedUp = false;

    // Change to the scene
    const sceneIndex = scenes.findIndex(s => s.id === sceneId);
    if (sceneIndex !== -1 && (sceneIndex !== currentSceneIndexRef.current || currentSceneIdRef.current !== sceneId)) {
      setCurrentSceneId(sceneId);
      setCurrentSceneIndex(sceneIndex);
    }

    // Reset progress if scene changed or restart triggered
    if (playTourLastSceneIndexRef.current !== currentPlayTourSceneIndex || playTourRestartTriggerRef.current !== restartTrigger) {
      playTourProgressRef.current = 0;
      playTourLastSceneIndexRef.current = currentPlayTourSceneIndex;
      playTourRestartTriggerRef.current = restartTrigger;
    }

    const pathPlayer = createCameraPathPlayer(pScene, pScene.transition_direction || 'forward');
    const targetStart = pathPlayer.at(0);
    const fromCamera = currentCameraRef.current;

    const startScenePath = () => {
      if (isCleanedUp) return;
      const moveDuration = pathPlayer.duration;
      // Calculate start time based on saved progress to allow resuming
      const startTime = Date.now() - (playTourProgressRef.current * moveDuration);
      const waitDuration = Math.max(0, pScene.wait_duration ?? 0);

      const finishStep = () => {
        if (isCleanedUp) return;
        if (isSingleStep) {
          setIsPlayingTour(false);
          setIsSingleStep(false);
        } else {
          setCurrentPlayTourSceneIndex(prev => prev + 1);
        }
      };

      const animateCamera = () => {
        if (isCleanedUp) return;

        const elapsed = Date.now() - startTime;
        const progress = Math.min(elapsed / moveDuration, 1);

        // Save progress for resume functionality
        playTourProgressRef.current = progress;

        // Transition Direction & Calculations
        const direction = pScene.transition_direction || 'forward';

        // Use centralized offset calculation for enhanced intensities
        // Steps with path points follow the drawn path only; the direction arc is for simple start→end moves
        const { yawOffset, pitchOffset, fovOffset } = pathPlayer.hasPoints
          ? { yawOffset: 0, pitchOffset: 0, fovOffset: 0 }
          : calculateTransitionOffsets(direction, progress);

        // Follow the drawn path: start pause, then start → points → end with their own timing
        const pathPoint = pathPlayer.at(progress * moveDuration);
        const currentYaw = pathPoint.yaw + yawOffset;
        const currentPitch = Math.max(-85, Math.min(85, pathPoint.pitch + pitchOffset));
        const currentFov = Math.max(20, Math.min(120, pathPoint.fov + fovOffset));

        // Use state-based camera control
        setCurrentCamera({ yaw: currentYaw, pitch: currentPitch, fov: currentFov });

        if (progress < 1) {
          animationFrameId = requestAnimationFrame(animateCamera);
        } else if (waitDuration <= 0) {
          finishStep();
        } else {
          // Animation complete, wait then move to next scene
          timeoutId = setTimeout(finishStep, waitDuration);
        }
      };

      animateCamera();
    };

    // Brief inter-scene camera transition if coming from another scene/angle:
    if (fromCamera && playTourProgressRef.current === 0) {
      let deltaYaw = (targetStart.yaw - fromCamera.yaw) % 360;
      while (deltaYaw > 180) deltaYaw -= 360;
      while (deltaYaw < -180) deltaYaw += 360;

      const deltaPitch = targetStart.pitch - fromCamera.pitch;
      const deltaFov = targetStart.fov - fromCamera.fov;
      const angularDist = Math.hypot(deltaYaw, deltaPitch);

      if (angularDist > 1 || Math.abs(deltaFov) > 1) {
        // Quick orientation blend while the new scene cross-fades in
        const turnDuration = Math.round(Math.min(350, Math.max(180, 150 + angularDist * 0.8)));
        const turnStart = Date.now();
        const easeInOutSine = (t: number) => 0.5 * (1 - Math.cos(Math.PI * t));

        const animateInterSceneTurn = () => {
          if (isCleanedUp) return;
          const elapsed = Date.now() - turnStart;
          const p = Math.min(elapsed / turnDuration, 1);
          const eased = easeInOutSine(p);

          setCurrentCamera({
            yaw: fromCamera.yaw + deltaYaw * eased,
            pitch: fromCamera.pitch + deltaPitch * eased,
            fov: fromCamera.fov + deltaFov * eased
          });

          if (p < 1) {
            animationFrameId = requestAnimationFrame(animateInterSceneTurn);
          } else {
            startScenePath();
          }
        };

        animationFrameId = requestAnimationFrame(animateInterSceneTurn);
      } else {
        startScenePath();
      }
    } else {
      setCurrentCamera(targetStart);
      startScenePath();
    }

    return () => {
      isCleanedUp = true;
      if (animationFrameId !== null) cancelAnimationFrame(animationFrameId);
      if (timeoutId !== null) clearTimeout(timeoutId);
    };
  }, [isPlayingTour, selectedPlayTourId, currentPlayTourSceneIndex, playTours, scenes, restartTrigger, isSingleStep]);

  const handleSceneChange = useCallback((sceneId: string) => {
    if (sceneId === currentSceneId) return; // Don't transition to the same scene

    // This is hotspot navigation, not manual scene change
    setIsManualSceneChange(false);

    setIsTransitioning(true);

    // Update both scene ID and index
    setCurrentSceneId(sceneId);
    const newIndex = scenes.findIndex(s => s.id === sceneId);
    if (newIndex !== -1) {
      setCurrentSceneIndex(newIndex);
    }

    // Sync Play Tour progress bar if expected scene is in the current tour
    if (selectedPlayTourId) {
      const selectedTour = playTours.find(t => t.id === selectedPlayTourId);
      if (selectedTour && selectedTour.play_tour_scenes) {
        const matchingIndex = selectedTour.play_tour_scenes.findIndex((ps: any) => ps.scene_id === sceneId);
        if (matchingIndex !== -1) {
          setCurrentPlayTourSceneIndex(matchingIndex);
        }
      }
    }

    // Reset transition state after scene has time to load
    setTimeout(() => {
      setIsTransitioning(false);
    }, 1500);
  }, [currentSceneId, scenes, selectedPlayTourId, playTours]);

  // Calculate scenes to preload (tiles)
  const preloadSceneIds = useMemo(() => {
    const ids: string[] = [];

    // 1. Play Tour - Look ahead 2 scenes
    if (isPlayingTour && selectedPlayTourId) {
      const selectedTour = playTours.find(t => t.id === selectedPlayTourId);
      if (selectedTour && selectedTour.play_tour_scenes) {
        // Next scene
        const nextPtScene = selectedTour.play_tour_scenes[currentPlayTourSceneIndex + 1];
        if (nextPtScene) ids.push(nextPtScene.scene_id);

        // Second next scene
        const secondPtScene = selectedTour.play_tour_scenes[currentPlayTourSceneIndex + 2];
        if (secondPtScene) ids.push(secondPtScene.scene_id);
      }
    }
    // 2. Standard sequential
    else if (scenes.length > 0) {
      const nextIndex = (currentSceneIndex + 1) % scenes.length;
      if (scenes[nextIndex]) ids.push(scenes[nextIndex].id);
    }

    return ids;
  }, [isPlayingTour, selectedPlayTourId, currentPlayTourSceneIndex, playTours, currentSceneIndex, scenes]);

  const handleCenterPlayClick = useCallback(() => {
    setHasStartedFullscreenPreview(true);
    if (playTours.length > 0) {
      const selectedTour = playTours.find(t => t.id === selectedPlayTourId);
      const isTourFinished = selectedTour && currentPlayTourSceneIndex >= (selectedTour.play_tour_scenes?.length || 0);

      // Only reset to the beginning if the tour hasn't started yet or if it has already finished
      if (!hasPlayTourStarted || isTourFinished) {
        setCurrentPlayTourSceneIndex(0);
        setHasPlayTourStarted(true);

        // Force navigation to the first scene of the play tour
        if (selectedTour && selectedTour.play_tour_scenes?.length > 0) {
          const firstSceneId = selectedTour.play_tour_scenes[0].scene_id;
          if (currentSceneId !== firstSceneId) {
            handleSceneChange(firstSceneId);
          }
        }
      }

      setIsPlayingTour(true);
    } else {
      setIsAutoplay(true);
    }
  }, [playTours, selectedPlayTourId, currentSceneId, handleSceneChange, hasPlayTourStarted, currentPlayTourSceneIndex]);

  const handleOverlayPause = useCallback(() => {
    if (isPlayingTour) setIsPlayingTour(false);
    if (isAutoplay) setIsAutoplay(false);
    triggerPauseAnimation();
  }, [isPlayingTour, isAutoplay]);

  // Preview a scene with specific camera position (for Play Tour editor)
  const handlePreviewScene = useCallback((sceneId: string, yaw: number, pitch: number, fov: number) => {
    // Change to the scene if different
    if (sceneId !== currentSceneId) {
      handleSceneChange(sceneId);
      // Wait for scene to load then set camera position
      setTimeout(() => {
        setPreviewCameraPosition({ yaw, pitch, fov });
      }, 500);
    } else {
      // Same scene, set camera immediately
      setPreviewCameraPosition({ yaw, pitch, fov });
    }
  }, [currentSceneId, handleSceneChange]);

  // Play camera animation from start to end position (for Play Tour editor)
  const animationRef = useRef<number | null>(null);
  const handlePlaySceneAnimation = useCallback((
    sceneId: string,
    startYaw: number, startPitch: number, startFov: number,
    endYaw: number, endPitch: number, endFov: number,
    duration: number,
    transitionDirection: string = 'forward',
    waypoints?: PlayTourScene['waypoints'],
    startHold?: number
  ) => {
    const previewPlayer = createCameraPathPlayer({
      start_yaw: startYaw, start_pitch: startPitch, start_fov: startFov,
      end_yaw: endYaw, end_pitch: endPitch, end_fov: endFov,
      waypoints, move_duration: duration || 5000, start_hold: startHold,
    }, transitionDirection);
    // Full length of the move: start pause + path with any per-point times
    const animDuration = previewPlayer.duration;

    // Cancel any existing animation
    if (animationRef.current) {
      cancelAnimationFrame(animationRef.current);
    }

    const startAnimation = () => {
      const startTime = Date.now();

      const animate = () => {
        const elapsed = Date.now() - startTime;
        const progress = Math.min(elapsed / animDuration, 1);


        // Use centralized offset calculation for enhanced intensities
        const { yawOffset, pitchOffset, fovOffset } = previewPlayer.hasPoints
          ? { yawOffset: 0, pitchOffset: 0, fovOffset: 0 }
          : calculateTransitionOffsets(transitionDirection, progress);

        // Follow the drawn path: start → waypoints → end
        const pathPoint = previewPlayer.at(progress * animDuration);
        const currentYaw = pathPoint.yaw + yawOffset;
        const currentPitch = Math.max(-85, Math.min(85, pathPoint.pitch + pitchOffset));
        const currentFov = Math.max(20, Math.min(120, pathPoint.fov + fovOffset));

        // Use direct camera control
        if (cameraControlRef.current) {
          cameraControlRef.current.setCamera(currentYaw, currentPitch, currentFov);
        }

        if (progress < 1) {
          animationRef.current = requestAnimationFrame(animate);
        } else {
          animationRef.current = null;
          if (cameraControlRef.current) {
            cameraControlRef.current.setCamera(endYaw, endPitch, endFov);
          }
        }
      };

      animationRef.current = requestAnimationFrame(animate);
    };

    // Change to the scene if different, then start animation
    if (sceneId !== currentSceneId) {
      handleSceneChange(sceneId);
      // Wait for scene to load then start animation
      setTimeout(() => {
        // Force start position via state as backup
        setPreviewCameraPosition({ yaw: startYaw, pitch: startPitch, fov: startFov });

        if (cameraControlRef.current) {
          cameraControlRef.current.setCamera(startYaw, startPitch, startFov);
        }
        setTimeout(startAnimation, 100);
      }, 600);
    } else {
      // Same scene, set start position and begin animation
      setPreviewCameraPosition({ yaw: startYaw, pitch: startPitch, fov: startFov });

      if (cameraControlRef.current) {
        cameraControlRef.current.setCamera(startYaw, startPitch, startFov);
      }
      setTimeout(startAnimation, 100);
    }
  }, [currentSceneId, handleSceneChange]);

  const handleSceneChangeByIndex = useCallback((index: number) => {
    if (index === currentSceneIndex || isTransitioning) return;

    // Mark this as a manual scene change (user clicked navigation buttons)
    setIsManualSceneChange(true);

    setIsTransitioning(true);

    // Immediate scene change with enhanced loading feedback
    setTimeout(() => {
      setCurrentSceneIndex(index);
      setCurrentSceneId(scenes[index]?.id || '');
    }, 50);

    // Reset transition state after scene loads
    setTimeout(() => {
      setIsTransitioning(false);
    }, 1200);
  }, [currentSceneIndex, isTransitioning, scenes]);

  const handlePrevScene = useCallback(() => {
    if (isTransitioning) return;

    if (selectedPlayTourId) {
      const selectedTour = playTours.find(t => t.id === selectedPlayTourId);
      if (selectedTour && selectedTour.play_tour_scenes && currentPlayTourSceneIndex > 0) {
        const newIndex = currentPlayTourSceneIndex - 1;
        setCurrentPlayTourSceneIndex(newIndex);

        // Mark this as a non-manual scene change to allow play tour effect to manage transition
        setIsManualSceneChange(false);

        // Interrupt active autoplay
        setIsAutoplay(false);
        playTourProgressRef.current = 0;

        if (!isPlayingTour) {
          setIsSingleStep(true);
          setIsPlayingTour(true);
          setHasPlayTourStarted(true);
        }
      }
    } else {
      // Navigate through base scenes
      const newIndex = (currentSceneIndex - 1 + scenes.length) % scenes.length;
      handleSceneChangeByIndex(newIndex);
    }
  }, [currentSceneIndex, scenes.length, handleSceneChangeByIndex, selectedPlayTourId, playTours, currentPlayTourSceneIndex, isPlayingTour]);

  const handleNextScene = useCallback(() => {
    if (isTransitioning) return;

    if (selectedPlayTourId) {
      const selectedTour = playTours.find(t => t.id === selectedPlayTourId);
      if (selectedTour && selectedTour.play_tour_scenes && currentPlayTourSceneIndex < selectedTour.play_tour_scenes.length - 1) {
        const newIndex = currentPlayTourSceneIndex + 1;
        setCurrentPlayTourSceneIndex(newIndex);

        // Mark this as a non-manual scene change to allow play tour effect to manage transition
        setIsManualSceneChange(false);

        // Interrupt active autoplay
        setIsAutoplay(false);
        playTourProgressRef.current = 0;

        if (!isPlayingTour) {
          setIsSingleStep(true);
          setIsPlayingTour(true);
          setHasPlayTourStarted(true);
        }
      }
    } else {
      // Navigate through base scenes
      const newIndex = (currentSceneIndex + 1) % scenes.length;
      handleSceneChangeByIndex(newIndex);
    }
  }, [currentSceneIndex, scenes.length, handleSceneChangeByIndex, selectedPlayTourId, playTours, currentPlayTourSceneIndex, isPlayingTour]);

  const handleHotspotClick = useCallback((hotspot: Hotspot) => {
    // Pause any active autoplay when user manually interacts with hotspots
    if (isAutoplay) {
      setIsAutoplay(false);
    }
    if (isPlayingTour) {
      setIsPlayingTour(false);
    }

    if (hotspot.kind === 'navigation') {
      let targetSceneId = hotspot.target_scene_id;
      if (!targetSceneId && hotspot.payload) {
        try {
          const payload = typeof hotspot.payload === 'string' ? JSON.parse(hotspot.payload) : hotspot.payload;
          targetSceneId = payload.targetSceneId;
        } catch (err) {
          console.error('Invalid hotspot payload:', err);
        }
      }
      if (targetSceneId) {
        handleSceneChange(targetSceneId);
      }
    } else if (hotspot.kind === 'info') {
      // Handle info hotspots - show information modal/popup
      try {
        const payload = JSON.parse(hotspot.payload || '{}');
        const infoText = payload.infoText || payload.text || 'No information available';

        // Escape HTML to prevent XSS
        const escapeHtml = (text: string) => {
          const div = document.createElement('div');
          div.textContent = text;
          return div.innerHTML;
        };

        // Pause autoplay when modal opens (already handled above, but keeping for info modals)
        const wasAutoplayActive = isAutoplay;
        const wasPlayingTourActive = isPlayingTour;

        if (isAutoplay) setIsAutoplay(false);
        if (isPlayingTour) setIsPlayingTour(false);
        setIsInfoModalOpen(true);

        // Create and show info modal
        const modal = document.createElement('div');
        modal.className = 'fixed inset-0 bg-black/50 backdrop-blur-sm z-[100] flex items-center justify-center p-4';
        modal.innerHTML = `
          <div class="bg-white rounded-2xl shadow-2xl max-w-md w-full mx-4 overflow-hidden">
            <div class="flex items-center justify-between p-6 border-b border-gray-200">
              <h3 class="text-xl font-semibold text-gray-900">Information</h3>
              <button class="info-modal-close text-gray-400 hover:text-gray-600 transition-colors cursor-pointer">
                <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path>
                </svg>
              </button>
            </div>
            <div class="p-6">
              <p class="text-gray-700 leading-relaxed">${escapeHtml(infoText)}</p>
            </div>
          </div>
        `;

        // Add click handlers
        const closeModal = () => {
          if (containerRef.current && containerRef.current.contains(modal)) {
            containerRef.current.removeChild(modal);
          }
          setIsInfoModalOpen(false);
          // Resume autoplay when modal closes
          if (wasAutoplayActive) {
            setIsAutoplay(true);
          }
          if (wasPlayingTourActive) {
            setIsPlayingTour(true);
          }
        };

        modal.addEventListener('click', (e) => {
          if (e.target === modal) closeModal();
        });

        modal.querySelector('.info-modal-close')?.addEventListener('click', closeModal);

        if (containerRef.current) {
          containerRef.current.appendChild(modal);
        } else {
          document.body.appendChild(modal);
        }

      } catch (error) {
        console.error('Error parsing info hotspot payload:', error);
        alert('Information not available');
      }
    } else if (hotspot.kind === 'link') {
      // Handle link hotspots - open external URL
      try {
        const payload = JSON.parse(hotspot.payload || '{}');
        const url = payload.url || payload.externalUrl;

        if (url) {
          // Ensure URL has protocol
          const fullUrl = url.startsWith('http') ? url : `https://${url}`;
          window.open(fullUrl, '_blank', 'noopener,noreferrer');
        } else {
          alert('Link URL not available');
        }
      } catch (error) {
        console.error('Error parsing link hotspot payload:', error);
        alert('Link not available');
      }
    }
  }, [handleSceneChange, isAutoplay, isPlayingTour, setIsPlayingTour, setIsInfoModalOpen, containerRef]);

  // Play Tour camera path: shown in the viewer, and while drawing, clicks on the photo add points
  const [cameraPathPreview, setCameraPathPreview] = useState<{ sceneId: string; points: CameraPoint[]; onPointMove: (index: number, yaw: number, pitch: number) => void } | null>(null);
  const pathDrawHandlerRef = useRef<((yaw: number, pitch: number) => void) | null>(null);
  const [isDrawingPath, setIsDrawingPath] = useState(false);
  const handlePathDrawingChange = useCallback((handler: ((yaw: number, pitch: number) => void) | null) => {
    pathDrawHandlerRef.current = handler;
    setIsDrawingPath(Boolean(handler));
  }, []);

  const handleHotspotCreate = useCallback((yaw: number, pitch: number) => {
    if (pathDrawHandlerRef.current) {
      pathDrawHandlerRef.current(yaw, pitch);
      return;
    }
    setPlacing(null);
    if (editPanel === 'hotspots') {
      setPendingHotspot({ yaw, pitch });
      setShowHotspotDialog(true);
    } else if (editPanel === 'overlays') {
      setPendingOverlay({ yaw, pitch });
      setShowOverlayDialog(true);
    }
  }, [editPanel]);

  const startPlacing = useCallback((kind: 'hotspots' | 'overlays') => {
    setEditPanel(kind);
    setPlacing(kind);
  }, []);

  // Esc cancels placement; leaving edit mode cancels it too
  useEffect(() => {
    if (!placing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPlacing(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [placing]);

  useEffect(() => {
    if (!isEditMode) setPlacing(null);
  }, [isEditMode]);

  const createHotspot = useCallback(async () => {
    if (!pendingHotspot) return;

    // Validate required fields based on hotspot type
    if (hotspotType === 'navigation' && !selectedTargetScene) return;
    if (hotspotType === 'info' && !infoText.trim()) return;
    if (hotspotType === 'link' && !linkUrl.trim()) return;

    try {
      setIsLoading(true);
      let payload: any = {};
      let hotspotData: any = {
        kind: hotspotType,
        yaw: pendingHotspot.yaw,
        pitch: pendingHotspot.pitch,
        scene_id: currentSceneId,
        payload
      };

      if (hotspotType === 'navigation') {
        hotspotData.target_scene_id = selectedTargetScene;
        hotspotData.transition_direction = transitionDirection; // Add direction to data
        const targetScene = scenes.find(s => s.id === selectedTargetScene);
        payload = {
          label: `Go to ${targetScene?.name || 'Scene'}`,
          targetSceneId: selectedTargetScene,
          rotation: {
            enabled: true,
            direction: 'left-to-right',
            speed: 0.5,
            autoStart: true,
            loop: true,
            autoReverse: false
          }
        };
      } else if (hotspotType === 'info') {
        payload = {
          label: infoText.trim().length > 20
            ? `${infoText.trim().substring(0, 20)}...`
            : infoText.trim(),
          infoText: infoText.trim()
        };
      } else if (hotspotType === 'link') {
        let linkLabel = 'External Link';
        try {
          const urlObj = new URL(linkUrl.trim());
          linkLabel = `Link to ${urlObj.hostname}`;
        } catch {
          linkLabel = 'External Link';
        }
        payload = {
          label: linkLabel,
          url: linkUrl.trim()
        };
      }

      // Update payload in hotspotData
      hotspotData.payload = payload;
      const newHotspot = await HotspotsAPI.createHotspot(tour.id, hotspotData);
      const updatedHotspots = [...hotspots, newHotspot];
      setHotspots(updatedHotspots);

      // Force a re-render by triggering a small state change
      setTimeout(() => {
        setHotspots(prev => [...prev]);
      }, 100);

      // Clear form and close dialog
      setShowHotspotDialog(false);
      setPendingHotspot(null);
      setSelectedTargetScene('');
      setInfoText('');
      setLinkUrl('');
      setHotspotType('navigation');
      setError(null);
    } catch (err) {
      console.error('Failed to create hotspot:', err);
      setError('Failed to create hotspot');
    } finally {
      setIsLoading(false);
    }
  }, [pendingHotspot, selectedTargetScene, transitionDirection, infoText, linkUrl, hotspotType, tour.id, currentSceneId, hotspots, scenes]);

  // Immediate visual update function (no API call)
  const updateHotspotVisually = useCallback((updatedHotspot: Hotspot) => {
    if (!updatedHotspot.id) return;

    // Update local state immediately for visual feedback
    setHotspots(prevHotspots =>
      prevHotspots.map(h =>
        h.id === updatedHotspot.id
          ? { ...h, yaw: updatedHotspot.yaw, pitch: updatedHotspot.pitch }
          : h
      )
    );
  }, []);

  // API update function (called after debounce)
  const updateHotspotAPI = useCallback(async (updatedHotspot: Hotspot) => {
    if (!updatedHotspot.id) return;

    try {
      // Add to pending saves
      setPendingSaves(prev => new Set(prev).add(updatedHotspot.id!));

      // Send the full hotspot data with updated position
      const updateData = {
        id: updatedHotspot.id,
        tour_id: tour.id,
        scene_id: currentSceneId,
        target_scene_id: updatedHotspot.target_scene_id,
        kind: updatedHotspot.kind,
        yaw: updatedHotspot.yaw,
        pitch: updatedHotspot.pitch,
        payload: typeof updatedHotspot.payload === 'object'
          ? JSON.stringify(updatedHotspot.payload)
          : updatedHotspot.payload
      };

      await HotspotsAPI.updateHotspot(
        tour.id,
        currentSceneId,
        updatedHotspot.id,
        updateData as any
      );

      setError(null);
    } catch (err) {
      console.error('Failed to update hotspot:', err);
      setError('Failed to update hotspot position');

    } finally {
      // Remove from pending saves
      setPendingSaves(prev => {
        const newSet = new Set(prev);
        newSet.delete(updatedHotspot.id!);
        return newSet;
      });
    }
  }, [tour.id, currentSceneId]);

  // Combined update function that handles both immediate visual update and debounced API call
  const updateHotspot = useCallback((updatedHotspot: Hotspot) => {
    // Immediate visual update for smooth dragging
    updateHotspotVisually(updatedHotspot);
  }, [updateHotspotVisually]);

  // Function to update hotspot coordinates from manual input
  const updateHotspotCoordinates = useCallback((hotspotId: string, yaw: number, pitch: number) => {
    const hotspot = hotspots.find(h => h.id === hotspotId);
    if (!hotspot) return;

    // Create updated hotspot with new coordinates
    const updatedHotspot = {
      ...hotspot,
      yaw: yaw,
      pitch: pitch
    };

    // Use the existing updateHotspot function for real-time updates
    updateHotspot(updatedHotspot);
  }, [hotspots, updateHotspot]);

  const deleteHotspot = useCallback(async (hotspotId: string) => {
    if (!hotspotId) return;

    try {
      setDeletingHotspotId(hotspotId);
      await HotspotsAPI.deleteHotspot(tour.id, currentSceneId, hotspotId);
      setHotspots(hotspots.filter(h => h.id !== hotspotId));
      setError(null);
    } catch (err) {
      console.error('Failed to delete hotspot:', err);
      setError('Failed to delete hotspot');
    } finally {
      setDeletingHotspotId(null);
    }
  }, [hotspots, tour.id, currentSceneId]);

  // Overlay management functions
  const handleOverlayAdded = useCallback((overlay: Overlay) => {
    setOverlays(prev => [...prev, overlay]);
  }, []);

  const handleOverlayDeleted = useCallback(async (overlayId: string) => {
    try {
      setDeletingOverlayId(overlayId);
      await tourService.deleteOverlay(currentSceneId, overlayId);
      setOverlays(prev => prev.filter(o => o.id !== overlayId));
      setError(null);
    } catch (err) {
      console.error('Failed to delete overlay:', err);
      setError('Failed to delete overlay');
    } finally {
      setDeletingOverlayId(null);
    }
  }, [currentSceneId]);

  const handleOverlayUpdated = useCallback(async (overlay: Overlay) => {
    if (!overlay.id) return;

    try {
      const updated = await tourService.updateOverlay(currentSceneId, overlay.id, overlay);
      setOverlays(prev => prev.map(o => o.id === overlay.id ? updated : o));
      setError(null);
    } catch (err) {
      console.error('Failed to update overlay:', err);
      setError('Failed to update overlay');
    }
  }, [currentSceneId]);

  // Starting view: capture the live camera angle as the angle this scene opens at
  const [savingView, setSavingView] = useState(false);
  const [viewSavedSceneId, setViewSavedSceneId] = useState<string | null>(null);

  const handleSetStartingView = useCallback(async () => {
    if (!currentScene) return;
    const view = {
      yaw: Math.round(currentCamera.yaw * 100) / 100,
      pitch: Math.round(currentCamera.pitch * 100) / 100,
      fov: Math.round(currentCamera.fov * 100) / 100,
    };

    try {
      setSavingView(true);
      await tourService.updateSceneView(currentScene.id, view);
      // Update in place rather than replacing the scene object: CubeMapViewer reloads tiles
      // and resets the camera whenever currentScene changes identity
      Object.assign(currentScene, view);
      setViewSavedSceneId(currentScene.id);
      setTimeout(() => setViewSavedSceneId(null), 2500);
      setError(null);
    } catch (err) {
      console.error('Failed to save starting view:', err);
      setError('Failed to save starting view');
    } finally {
      setSavingView(false);
    }
  }, [currentScene, currentCamera]);

  // Walk points: aim a center crosshair at the floor, pick the destination room,
  // and optionally create the way back in that room in the same step
  const [walkMode, setWalkMode] = useState<'off' | 'aiming' | 'choosing'>('off');
  const [walkPoint, setWalkPoint] = useState<{ yaw: number; pitch: number } | null>(null);
  const [walkAddReturn, setWalkAddReturn] = useState(true);
  const [creatingWalk, setCreatingWalk] = useState(false);
  const [walkSearchQuery, setWalkSearchQuery] = useState('');
  const [walkSentinelVisible, setWalkSentinelVisible] = useState(false);
  const walkGridRef = useRef<HTMLDivElement>(null);
  const walkSentinelRef = useRef<HTMLDivElement>(null);
  const walkLastRequestedPageRef = useRef<number>(0);
  const onPageChangeRef = useRef(onPageChange);
  onPageChangeRef.current = onPageChange;

  const cancelWalk = useCallback(() => {
    setWalkMode('off');
    setWalkPoint(null);
    setWalkSearchQuery('');
    setWalkSentinelVisible(false);
    walkLastRequestedPageRef.current = 0;
  }, []);

  // A walk point belongs to the room it was aimed in
  useEffect(() => {
    cancelWalk();
  }, [currentSceneId, cancelWalk]);

  const placeWalkPoint = useCallback(() => {
    setWalkPoint({ yaw: currentCamera.yaw, pitch: currentCamera.pitch });
    setWalkSearchQuery('');
    walkLastRequestedPageRef.current = 0;
    setWalkMode('choosing');
  }, [currentCamera]);

  const walkAvailableScenes = useMemo(
    () => scenes.filter(s => s.id !== currentScene?.id),
    [scenes, currentScene?.id]
  );

  const walkFilteredScenes = useMemo(() => {
    const q = walkSearchQuery.trim().toLowerCase();
    if (!q) return walkAvailableScenes;
    return walkAvailableScenes.filter(s => (s.name || '').toLowerCase().includes(q));
  }, [walkAvailableScenes, walkSearchQuery]);

  const requestNextWalkPage = useCallback((force = false) => {
    if (currentPage >= totalPages || loadingMore) return;
    const nextPage = currentPage + 1;
    if (!force && walkLastRequestedPageRef.current >= nextPage) return;
    walkLastRequestedPageRef.current = nextPage;
    onPageChangeRef.current(nextPage);
  }, [currentPage, totalPages, loadingMore]);

  // Observe bottom sentinel in Walk Point room grid for auto-scroll pagination
  useEffect(() => {
    if (walkMode !== 'choosing' || currentPage >= totalPages) {
      setWalkSentinelVisible(false);
      return;
    }
    const root = walkGridRef.current;
    const sentinel = walkSentinelRef.current;
    if (!root || !sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        setWalkSentinelVisible(Boolean(entries[0]?.isIntersecting));
      },
      { root, rootMargin: '60px', threshold: 0 }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [walkMode, currentPage, totalPages, walkFilteredScenes.length]);

  // Auto-load remaining pages when scrolling to bottom OR searching in Walk Point modal
  useEffect(() => {
    if (walkMode !== 'choosing' || currentPage >= totalPages || loadingMore) return;
    if (walkSentinelVisible || walkSearchQuery.trim().length > 0) {
      requestNextWalkPage();
    }
  }, [walkMode, currentPage, totalPages, loadingMore, walkSentinelVisible, walkSearchQuery, requestNextWalkPage]);

  const createWalkLink = useCallback(async (targetSceneId: string) => {
    if (!walkPoint || !currentScene) return;
    const targetScene = scenes.find(s => s.id === targetSceneId);
    if (!targetScene) return;

    const navPayload = (to: Scene) => ({ label: `Go to ${to.name || 'Scene'}`, targetSceneId: to.id });

    try {
      setCreatingWalk(true);
      const created: Hotspot[] = [];
      created.push(await HotspotsAPI.createHotspot(tour.id, {
        kind: 'navigation',
        yaw: walkPoint.yaw,
        pitch: walkPoint.pitch,
        scene_id: currentScene.id,
        target_scene_id: targetScene.id,
        payload: navPayload(targetScene),
      }));

      // Way back: assume photos were shot facing the same way, so "back" is behind you.
      // It can be dragged into place afterwards if the panoramas aren't aligned.
      const alreadyLinkedBack = hotspots.some(h => h.scene_id === targetScene.id && h.target_scene_id === currentScene.id);
      if (walkAddReturn && !alreadyLinkedBack) {
        let backYaw = walkPoint.yaw + 180;
        if (backYaw > 180) backYaw -= 360;
        created.push(await HotspotsAPI.createHotspot(tour.id, {
          kind: 'navigation',
          yaw: backYaw,
          pitch: walkPoint.pitch,
          scene_id: targetScene.id,
          target_scene_id: currentScene.id,
          payload: navPayload(currentScene),
        }));
      }

      setHotspots(prev => [...prev, ...created]);
      setError(null);
      cancelWalk();
    } catch (err) {
      console.error('Failed to create walk point:', err);
      setError('Failed to create walk point');
    } finally {
      setCreatingWalk(false);
    }
  }, [walkPoint, currentScene, scenes, hotspots, walkAddReturn, tour.id, cancelWalk]);

  // Viewer fullscreen functionality
  const toggleViewerFullscreen = useCallback(() => {
    setIsViewerFullscreen(!isViewerFullscreen);
  }, [isViewerFullscreen]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && isViewerFullscreen) {
        setIsViewerFullscreen(false);
      }
    };

    if (isViewerFullscreen) {
      // If the tour is already playing or auto-rotating, don't show the play button again
      if (isPlayingTour || isAutoplay) {
        setHasStartedFullscreenPreview(true);
      }
      document.addEventListener('keydown', handleKeyDown);
      return () => {
        document.removeEventListener('keydown', handleKeyDown);
      };
    } else {
      setHasStartedFullscreenPreview(false);
    }
  }, [isViewerFullscreen, isPlayingTour, isAutoplay]);

  // Preload adjacent scenes for faster transitions
  useEffect(() => {
    const preloadScene = (sceneId: string) => {
      if (preloadedScenes.has(sceneId)) return;

      const scene = scenes.find(s => s.id === sceneId);
      if (!scene?.tiles_manifest) return;

      try {
        const manifest = typeof scene.tiles_manifest === 'string'
          ? JSON.parse(scene.tiles_manifest)
          : scene.tiles_manifest;

        if (manifest.type === 'cubemap' && manifest.levels?.length > 0) {
          // Preload level 1 tiles for quick initial display (level 0 is not generated)
          const faceOrder = ['right', 'left', 'top', 'bottom', 'front', 'back'];

          faceOrder.forEach(face => {
            // Level 1 has 2x2 tiles (1024px resolution with 512px tiles)
            for (let y = 0; y < 2; y++) {
              for (let x = 0; x < 2; x++) {
                const img = new Image();
                img.crossOrigin = 'anonymous';
                img.src = sceneTileUrl(sceneId, `${face}_l1_${x}_${y}`);
              }
            }
          });

          setPreloadedScenes((prev: Set<string>) => new Set(prev).add(sceneId));
        }
      } catch (error) {
        console.warn('Failed to preload scene:', sceneId, error);
      }
    };

    // Preload current scene and adjacent scenes
    const currentIndex = scenes.findIndex(s => s.id === currentSceneId);
    if (currentIndex !== -1) {
      // Preload previous scene
      if (currentIndex > 0) {
        preloadScene(scenes[currentIndex - 1].id);
      }
      // Preload next scene
      if (currentIndex < scenes.length - 1) {
        preloadScene(scenes[currentIndex + 1].id);
      }
    }

    // Preload scenes identified by preloadSceneIds
    preloadSceneIds.forEach(id => preloadScene(id));

  }, [currentSceneId, scenes, preloadedScenes, preloadSceneIds]);

  // Client-side only flag
  useEffect(() => {
    setIsClient(true);
  }, []);

  // Built-in autoplay mechanism (Syncs with progress bar)
  useEffect(() => {
    if (!isAutoplay || isTransitioning || scenes.length <= 1 || showHotspotDialog || showOverlayDialog) {
      if (autoplayTimeoutRef.current) {
        clearTimeout(autoplayTimeoutRef.current);
        autoplayTimeoutRef.current = null;
      }
      return;
    }

    // Clear any existing timeout
    if (autoplayTimeoutRef.current) {
      clearTimeout(autoplayTimeoutRef.current);
    }

    // Fixed 12 seconds to match progress bar duration
    const autoplayInterval = 12000;

    autoplayTimeoutRef.current = setTimeout(() => {
      const nextIndex = (currentSceneIndex + 1) % scenes.length;
      handleSceneChangeByIndex(nextIndex);
    }, autoplayInterval);

    // Cleanup function
    return () => {
      if (autoplayTimeoutRef.current) {
        clearTimeout(autoplayTimeoutRef.current);
        autoplayTimeoutRef.current = null;
      }
    };
  }, [isAutoplay, currentSceneIndex, scenes.length, isTransitioning, showHotspotDialog, showOverlayDialog, handleSceneChangeByIndex]);

  // Initialize background audio
  useEffect(() => {
    if (!isClient) return;

    setIsAudioLoading(true);

    let audioUrl = tour.background_audio_url ||
      (tour as any).backgroundAudioUrl;

    if (audioUrl) {
      // Try to extract direct audio URL from sharing services
      extractAndLoadAudio(audioUrl);
    } else {
      // No audio URL provided, load default audio
      loadDefaultAudio();
    }

    // Cleanup function to stop audio when component unmounts
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
        audioRef.current = null;
      }
      setIsAudioLoading(false);
    };
  }, [tour.background_audio_url, isClient]);

  const extractAndLoadAudio = async (originalUrl: string) => {
    try {
      // Check if it's a sharing service URL (be more specific about sharing services)
      const isFileSharing = (originalUrl.includes('jumpshare.com') && originalUrl.includes('/share/')) ||
        (originalUrl.includes('audio.com') && originalUrl.includes('/audio/')) ||
        (originalUrl.includes('soundcloud.com') && originalUrl.includes('/tracks/')) ||
        (originalUrl.includes('dropbox.com') && originalUrl.includes('/s/')) ||
        (originalUrl.includes('drive.google.com') && originalUrl.includes('/file/d/'));

      // If it's a sharing service, try extraction
      if (isFileSharing) {
        setAudioError('Loading audio...');

        try {
          const response = await fetch(`/api/extract-audio?url=${encodeURIComponent(originalUrl)}`);
          const result = await response.json();

          if (result.success && result.audioUrl) {
            // Don't show a message here, let loadAudioElement handle it
            loadAudioElement(result.audioUrl, true);
          } else {
            setAudioError(`${result.error} Please use direct audio URLs or sharing service URLs.`);
            loadAudioElement(originalUrl, true);
          }
        } catch (extractError) {
          setAudioError('Audio extraction failed. Please use direct audio URLs or sharing service URLs.');
          loadAudioElement(originalUrl, true);
        }
      } else {
        // Not a sharing service - it's a direct audio URL (user-provided file)
        // Load it directly without any warning
        loadAudioElement(originalUrl, false);
      }
    } catch (error) {
      console.error('[TourEditor] Audio processing error:', error);
      setAudioError('Failed to process audio URL');
    }
  };

  const loadDefaultAudio = async () => {
    // Default background audio when no audio is provided: a direct audio file URL, or none
    const defaultAudioUrl = process.env.NEXT_PUBLIC_DEFAULT_AUDIO_URL;
    if (!defaultAudioUrl) {
      setIsAudioLoading(false);
      setAudioError(null);
      return;
    }

    const audio = new Audio(defaultAudioUrl);
    audio.loop = true;
    audio.volume = 0.3; // Lower volume for default audio
    audio.crossOrigin = 'anonymous';

    audio.addEventListener('canplay', () => {
      setIsAudioLoading(false); // Default audio is ready
    });

    audio.addEventListener('error', (e) => {
      setIsAudioLoading(false); // Stop loading on error
      console.error('[TourEditor] Default audio loading error:', e);
      setAudioError('Default audio failed to load. Please enter your own audio URL.');
    });

    audio.addEventListener('play', () => {
      setIsAudioPlaying(true);
    });

    audio.addEventListener('pause', () => {
      setIsAudioPlaying(false);
    });

    audioRef.current = audio;
  };

  const loadAudioElement = (audioUrl: string, isFromSharingService: boolean) => {
    const audio = new Audio(audioUrl);
    audio.loop = true;
    audio.volume = 0.5;
    audio.crossOrigin = 'anonymous';

    audio.addEventListener('canplay', () => {
      setIsAudioLoading(false); // Audio is ready, stop loading

      if (isFromSharingService) {
        // For sharing services, show a brief success message then hide it
        setAudioError('✓ Audio ready');
        // Auto-hide success message after 2 seconds
        setTimeout(() => {
          setAudioError(null);
        }, 2000);
      } else {
        // For user-uploaded files, don't show any warning
        setAudioError(null);
      }
    });

    audio.addEventListener('error', (e) => {
      setIsAudioLoading(false); // Stop loading on error

      const errorMsg = audio.error?.message || 'Unknown error';

      if (isFromSharingService) {
        setAudioError('Extracted audio failed to load. Please use direct audio URLs or sharing service URLs.');
      } else {
        setAudioError(`Audio failed to load: ${errorMsg}. Please use direct audio file URLs or sharing service URLs.`);
      }
    });

    audio.addEventListener('play', () => {
      setIsAudioPlaying(true);
    });

    audio.addEventListener('pause', () => {
      setIsAudioPlaying(false);
    });

    audioRef.current = audio;
  };

  // Audio control functions
  const toggleAudio = async () => {
    if (!audioRef.current) {
      // Try to create audio if it doesn't exist
      let audioUrl = tour.background_audio_url ||
        (tour as any).backgroundAudioUrl;

      if (audioUrl) {
        setAudioError('Loading audio...');

        // Use the extraction system
        await extractAndLoadAudio(audioUrl);
      } else {
        setAudioError('No audio URL available');
        return; // Don't load default audio automatically
      }
    }

    if (audioRef.current) {
      if (isAudioPlaying) {
        audioRef.current.pause();
      } else {
        // Unmute if muted before playing
        if (audioRef.current.muted) {
          audioRef.current.muted = false;
          setIsAudioMuted(false);
        }
        audioRef.current.play().catch((err: any) => {
          console.error('Failed to play audio:', err);
          setAudioError(`Failed to play audio: ${err.message}. Click to try again.`);
        });
      }
    }
  };

  const toggleAudioMute = () => {
    if (!audioRef.current) return;

    audioRef.current.muted = !audioRef.current.muted;
    setIsAudioMuted(audioRef.current.muted);
  };

  const triggerPauseAnimation = () => {
    if (pauseTimeoutRef.current) clearTimeout(pauseTimeoutRef.current);
    setShowPauseOverlay(true);
    pauseTimeoutRef.current = setTimeout(() => setShowPauseOverlay(false), 500);
  };

  const toggleAutoplay = () => {
    if (playTours.length > 0 && selectedPlayTourId) {
      // Prioritize Play Tour when one is selected
      const nextState = !isPlayingTour;
      if (!nextState) {
        triggerPauseAnimation();
        // Keep current camera position when pausing (don't reset)
      } else {
        setIsAutoplay(false); // Disable normal sequential autoplay

        const selectedTour = playTours.find(t => t.id === selectedPlayTourId);
        if (selectedTour && selectedTour.play_tour_scenes) {
          // Reset to start if we finished the tour previously
          if (currentPlayTourSceneIndex >= selectedTour.play_tour_scenes.length) {
            setCurrentPlayTourSceneIndex(0);
          }
        }
      }
      setIsPlayingTour(nextState);
      if (nextState) setHasPlayTourStarted(true);
    } else {
      // No Play Tour selected, just toggle autoplay
      const nextState = !isAutoplay;
      if (!nextState) triggerPauseAnimation();
      setIsAutoplay(nextState);
    }
  };

  // Audio management functions
  const handleAudioUpdate = async () => {
    if (!newAudioUrl.trim() && !tour.background_audio_url) {
      setError('Please enter an audio URL or leave empty to remove audio');
      return;
    }

    setIsUpdatingAudio(true);
    setError(null);

    try {
      const updatedTour = await tourService.updateTourAudio(tour.id, newAudioUrl.trim(), tour);

      // Update local tour object
      tour.background_audio_url = updatedTour.background_audio_url;

      // Notify parent component
      if (onTourUpdate) {
        onTourUpdate(updatedTour);
      }

      // Stop current audio and reload with new URL
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
        setIsAudioPlaying(false);
      }

      // Reload audio with new URL
      setIsAudioLoading(true);
      if (updatedTour.background_audio_url) {
        await extractAndLoadAudio(updatedTour.background_audio_url);
      }
      // Don't load default audio if user removed audio - just stop playing

      setShowAudioSettings(false);
      setNewAudioUrl('');
      setAudioError('Audio updated successfully!');

      // Auto-hide success message
      setTimeout(() => {
        setAudioError(null);
      }, 3000);

    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update audio');
    } finally {
      setIsUpdatingAudio(false);
    }
  };

  const handleRemoveAudio = async () => {
    setIsUpdatingAudio(true);
    setError(null);

    try {
      const updatedTour = await tourService.updateTourAudio(tour.id, '', tour);

      // Update local tour object
      tour.background_audio_url = undefined;

      // Notify parent component
      if (onTourUpdate) {
        onTourUpdate(updatedTour);
      }

      // Stop current audio - don't load default
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
        setIsAudioPlaying(false);
      }

      setShowAudioSettings(false);
      setNewAudioUrl('');
      setAudioError('Audio removed.');
      setIsAudioLoading(false);

      // Auto-hide message
      setTimeout(() => {
        setAudioError(null);
      }, 3000);

    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove audio');
    } finally {
      setIsUpdatingAudio(false);
    }
  };

  return (
    <div className={`absolute inset-0 ${isViewerFullscreen ? 'fixed z-50 bg-black' : ''}`} ref={containerRef}>
      {/* Shared Viewer Instance - Persists across state changes */}
      <div className="w-full h-full relative touch-none select-none">
        <CubeMapViewer
          tour={tour}
          currentScene={currentScene}
          scenes={scenes}
          onSceneChange={handleSceneChange}
          onHotspotClick={handleHotspotClick}
          isEditMode={isViewerFullscreen ? false : (isEditMode || isDrawingPath)}
          onHotspotCreate={handleHotspotCreate}
          placementMode={(Boolean(placing) && isEditMode && !isViewerFullscreen) || isDrawingPath}
          cameraPath={cameraPathPreview && cameraPathPreview.sceneId === currentScene?.id ? cameraPathPreview.points : null}
          onCameraPathPointMove={cameraPathPreview && cameraPathPreview.sceneId === currentScene?.id ? cameraPathPreview.onPointMove : undefined}
          onHotspotUpdate={updateHotspot}
          onHotspotMoveEnd={updateHotspotAPI}
          // Hidden while auto-playing (unless editing); shown again on pause
          hotspots={(isViewerFullscreen && !hasStartedFullscreenPreview) || (!isEditMode && (isAutoplay || isPlayingTour)) ? [] : currentSceneHotspots}
          overlays={isViewerFullscreen && !hasStartedFullscreenPreview ? [] : currentSceneOverlays}
          autoRotate={isAutoplay}
          highlightedHotspotId={editingHotspot}
          onOverlayPause={handleOverlayPause}
          onCameraChange={(yaw, pitch, fov) => setCurrentCamera({ yaw, pitch, fov })}
          forcedCameraPosition={isPlayingTour ? currentCamera : previewCameraPosition}
          isPlaybackMode={isPlayingTour}
          cameraControlRef={cameraControlRef}
          preloadSceneIds={preloadSceneIds}
          isManualSceneChange={isManualSceneChange}
        />

        {/* Walk point: crosshair marks where the floor circle will go */}
        {walkMode === 'aiming' && (
          <>
            <div className="absolute inset-0 flex items-center justify-center z-40 pointer-events-none">
              <div className="w-16 h-16 rounded-full border-4 border-white bg-green-500/40 shadow-[0_0_0_2px_rgba(0,0,0,0.35)] flex items-center justify-center">
                <div className="w-2 h-2 rounded-full bg-white" />
              </div>
            </div>
            <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-50 bg-white rounded-xl shadow-2xl px-4 py-3 flex items-center gap-3 max-w-[90%]">
              <p className="text-sm text-gray-800">
                Drag the view until the circle sits on the floor where visitors should click to walk.
              </p>
              <button
                onClick={placeWalkPoint}
                className="px-4 py-2 rounded-lg text-sm font-semibold bg-green-600 text-white hover:bg-green-700 cursor-pointer whitespace-nowrap"
              >
                Place here
              </button>
              <button
                onClick={cancelWalk}
                className="px-3 py-2 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-100 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </>
        )}

        {/* Walk point: choose the room it leads to */}
        {walkMode === 'choosing' && (
          <div className="absolute inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg p-5">
              <div className="flex items-center justify-between mb-1">
                <h3 className="text-lg font-semibold text-gray-900">Walk to which room?</h3>
                <button onClick={cancelWalk} className="p-1 rounded hover:bg-gray-100 cursor-pointer" title="Cancel">
                  <X className="w-5 h-5 text-gray-600" />
                </button>
              </div>
              <p className="text-sm text-gray-600 mb-3">Visitors in <strong>{currentScene?.name}</strong> will click this spot to move there.</p>

              {/* Search rooms */}
              <div className="relative mb-3">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={walkSearchQuery}
                  onChange={(e) => setWalkSearchQuery(e.target.value)}
                  placeholder="Search scenes..."
                  autoFocus
                  className="w-full pl-9 pr-8 py-2 text-sm border border-gray-300 rounded-lg text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                />
                {walkSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setWalkSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div
                ref={walkGridRef}
                onScroll={(e) => {
                  const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
                  if (scrollHeight - scrollTop <= clientHeight + 60) {
                    requestNextWalkPage();
                  }
                }}
                className="max-h-72 overflow-y-auto pr-1"
              >
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {walkFilteredScenes.map(scene => {
                    const linked = hotspots.some(h => h.scene_id === currentScene?.id && h.target_scene_id === scene.id);
                    return (
                      <button
                        key={scene.id}
                        onClick={() => createWalkLink(scene.id)}
                        disabled={creatingWalk}
                        className="text-left rounded-lg border-2 border-gray-200 hover:border-green-500 overflow-hidden cursor-pointer disabled:opacity-50 disabled:cursor-wait"
                      >
                        <div className="aspect-video bg-gray-100">
                          {getSceneThumbnail(scene) && (
                            <img src={getSceneThumbnail(scene)} alt={scene.name} loading="lazy" className="w-full h-full object-cover" />
                          )}
                        </div>
                        <div className="px-2 py-1.5">
                          <p className="text-sm font-medium text-gray-900 truncate">{scene.name}</p>
                          {linked && <p className="text-xs text-amber-600">Already linked</p>}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {walkFilteredScenes.length === 0 && !loadingMore && currentPage >= totalPages && (
                  <p className="py-6 text-center text-sm text-gray-500">
                    {walkSearchQuery.trim()
                      ? `No scenes match "${walkSearchQuery.trim()}"`
                      : 'Upload at least one more 360° photo to link rooms together.'}
                  </p>
                )}

                {currentPage < totalPages && <div ref={walkSentinelRef} className="h-1" aria-hidden="true" />}

                {loadingMore && (
                  <div className="py-3 flex items-center justify-center gap-2 text-xs text-blue-600">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>
                      {walkSearchQuery.trim()
                        ? `Searching all scenes (page ${Math.min(currentPage + 1, totalPages)}/${totalPages})...`
                        : 'Loading more scenes...'}
                    </span>
                  </div>
                )}
              </div>

              {(currentPage < totalPages || (totalScenes && totalScenes > 1)) && (
                <div className="mt-2 flex items-center justify-between text-xs text-gray-500">
                  <span>
                    {walkSearchQuery.trim()
                      ? `${walkFilteredScenes.length} match${walkFilteredScenes.length === 1 ? '' : 'es'}${currentPage < totalPages ? ' so far' : ''}`
                      : totalScenes && totalScenes > 0
                        ? `Showing ${walkAvailableScenes.length} of ${Math.max(walkAvailableScenes.length, totalScenes - 1)} scenes`
                        : `${walkAvailableScenes.length} scenes`}
                  </span>
                  {currentPage < totalPages && !loadingMore && (
                    <button
                      type="button"
                      onClick={() => requestNextWalkPage(true)}
                      className="text-blue-600 hover:text-blue-700 font-medium cursor-pointer"
                    >
                      Load more
                    </button>
                  )}
                </div>
              )}

              <label className="mt-4 flex items-center gap-2 text-sm text-gray-800 cursor-pointer">
                <input type="checkbox" checked={walkAddReturn} onChange={e => setWalkAddReturn(e.target.checked)} />
                Also add the way back in that room
              </label>
              {creatingWalk && <p className="mt-2 text-sm text-gray-600">Linking rooms…</p>}
            </div>
          </div>
        )}

        {/* Pause Animation Overlay */}
        {showPauseOverlay && (
          <div className="absolute inset-0 flex items-center justify-center z-50 pointer-events-none">
            <div className="bg-black/60 rounded-full p-8 animate-in fade-in zoom-in duration-300">
              <svg className="w-16 h-16 text-white" fill="currentColor" viewBox="0 0 24 24">
                <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
              </svg>
            </div>
          </div>
        )}

        {/* Play Tour Title/Description Overlay */}
        {/* Rendered here to be behind the sidebar (z-40) but available in both modes */}
        <PlayTourOverlay
          title={playTourDisplayScenes ? playTourDisplayScenes[currentPlayTourSceneIndex]?.title : undefined}
          description={playTourDisplayScenes ? playTourDisplayScenes[currentPlayTourSceneIndex]?.description : undefined}
          isVisible={!!(hasPlayTourStarted && playTourDisplayScenes && playTourDisplayScenes[currentPlayTourSceneIndex])}
        />
      </div>

      {/* Fullscreen Mode UI Overlays */}
      {isViewerFullscreen ? (
        <div className="absolute inset-0 pointer-events-none">
          {!hasStartedFullscreenPreview && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-auto z-70">
              <button
                onClick={handleCenterPlayClick}
                className="bg-white/95 backdrop-blur-sm rounded-full p-6 hover:bg-white transition-all duration-300 shadow-2xl hover:scale-105 group cursor-pointer"
              >
                <Play className="w-12 h-12 text-gray-800 ml-1 group-hover:text-black transition-colors" />
              </button>
            </div>
          )}

          {/* Top Right Controls */}
          <div className={`absolute top-4 right-4 z-60 pointer-events-auto transition-opacity duration-300 flex gap-2 ${hasStartedFullscreenPreview ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
            {/* Audio Controls */}
            {isClient && (
              <button
                onClick={toggleAudio}
                disabled={isAudioLoading}
                className={`backdrop-blur-sm text-white p-2 rounded-full transition-colors cursor-pointer ${isAudioLoading
                  ? 'bg-blue-100 text-blue-600 cursor-not-allowed'
                  : isAudioPlaying
                    ? 'bg-green-600 hover:bg-green-700'
                    : 'bg-black/50 hover:bg-black/70'
                  }`}
                title={
                  isAudioLoading
                    ? 'Loading audio...'
                    : isAudioPlaying
                      ? 'Mute Audio'
                      : 'Play Audio'
                }
              >
                {isAudioLoading ? (
                  <div className="w-5 h-5 flex items-center justify-center">
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  </div>
                ) : isAudioPlaying ? (
                  <Volume2 className="w-5 h-5" />
                ) : (
                  <VolumeX className="w-5 h-5" />
                )}
              </button>
            )}

            {/* Exit Fullscreen Toggle */}
            <button
              onClick={toggleViewerFullscreen}
              className="bg-black/50 backdrop-blur-sm text-white p-2 rounded-full hover:bg-black/70 transition-colors cursor-pointer"
              title="Exit fullscreen (ESC)"
            >
              <Minimize className="w-5 h-5" />
            </button>
          </div>

          {/* Bottom Left Controls */}
          <div className={`absolute bottom-6 left-6 z-30 pointer-events-auto transition-opacity duration-300 ${hasStartedFullscreenPreview ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
            <div className="flex items-center gap-4">
              {/* Navigation Controls */}
              {scenes.length > 1 && (
                <div className="flex items-center bg-white/95 backdrop-blur-sm rounded-full px-1 py-1 shadow-lg border border-white/20">
                  <button
                    onClick={handlePrevScene}
                    disabled={isTransitioning}
                    className="relative p-2.5 hover:bg-gray-100 rounded-full transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer group"
                  >
                    <ChevronLeft className="w-4 h-4 text-gray-700 group-hover:text-gray-900 transition-colors" />
                    <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 opacity-0 group-hover:opacity-100 transition-all duration-200 pointer-events-none">
                      <div className="bg-black/80 backdrop-blur-sm text-white text-sm px-3 py-2 rounded-lg whitespace-nowrap">Previous</div>
                      <div className="absolute top-full left-1/2 transform -translate-x-1/2 w-0 h-0 border-l-2 border-r-2 border-t-4 border-transparent border-t-black/80"></div>
                    </div>
                  </button>
                  <button
                    onClick={toggleAutoplay}
                    className="relative p-2.5 hover:bg-gray-100 rounded-full transition-all duration-200 cursor-pointer group"
                  >
                    {isPlayingTour || isAutoplay ? (
                      <div className="w-4 h-4 flex items-center justify-center">
                        <div className="w-1 h-3 bg-red-500 rounded-sm mr-0.5 group-hover:bg-red-600 transition-colors"></div>
                        <div className="w-1 h-3 bg-red-500 rounded-sm group-hover:bg-red-600 transition-colors"></div>
                      </div>
                    ) : (
                      <Play className="w-4 h-4 text-red-500 ml-0.5 group-hover:text-red-600 transition-colors" />
                    )}
                    <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 opacity-0 group-hover:opacity-100 transition-all duration-200 pointer-events-none">
                      <div className="bg-black/80 backdrop-blur-sm text-white text-sm px-3 py-2 rounded-lg whitespace-nowrap">
                        {isPlayingTour ? 'Stop Play Tour' : isAutoplay ? 'Pause' : 'Play'}
                      </div>
                      <div className="absolute top-full left-1/2 transform -translate-x-1/2 w-0 h-0 border-l-2 border-r-2 border-t-4 border-transparent border-t-black/80"></div>
                    </div>
                  </button>
                  <button
                    onClick={handleNextScene}
                    disabled={isTransitioning}
                    className="relative p-2.5 hover:bg-gray-100 rounded-full transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer group"
                  >
                    <ChevronRight className="w-4 h-4 text-gray-700 group-hover:text-gray-900 transition-colors" />
                    <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 opacity-0 group-hover:opacity-100 transition-all duration-200 pointer-events-none">
                      <div className="bg-black/80 backdrop-blur-sm text-white text-sm px-3 py-2 rounded-lg whitespace-nowrap">Next</div>
                      <div className="absolute top-full left-1/2 transform -translate-x-1/2 w-0 h-0 border-l-2 border-r-2 border-t-4 border-transparent border-t-black/80"></div>
                    </div>
                  </button>
                </div>
              )}

              {/* Walking Man Icon - Shows when tour is paused (like Matterport) */}
              {!isAutoplay && !isPlayingTour && !isTransitioning && (
                <div className="bg-white rounded-full p-2.5 flex items-center justify-center shadow-lg border border-gray-200 transition-all duration-500">
                  <Icon
                    icon="mdi:walk"
                    width="20"
                    height="20"
                    className="text-red-500"
                  />
                </div>
              )}
            </div>
          </div>

          <div className={`transition-opacity duration-300 ${hasStartedFullscreenPreview && (isAutoplay || isPlayingTour) ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
            <ProgressBar
              scenes={playTourDisplayScenes || scenes}
              currentSceneIndex={selectedPlayTourId ? currentPlayTourSceneIndex : currentSceneIndex}
              isAutoplay={isAutoplay || (!!selectedPlayTourId && isPlayingTour)}
              segmentDuration={selectedPlayTourId && playTourDisplayScenes ?
                ((playTourDisplayScenes[currentPlayTourSceneIndex]?.move_duration || 2000) +
                  Math.max(0, playTourDisplayScenes[currentPlayTourSceneIndex]?.wait_duration ?? 0)) : 12000}
              isTransitioning={isTransitioning}
              forcedProgress={playTourProgressRef.current}
              onSceneChange={(index) => {
                if (selectedPlayTourId ? (index === currentPlayTourSceneIndex) : (index === currentSceneIndex)) {
                  setRestartTrigger(prev => prev + 1);
                }

                if (selectedPlayTourId && playTourDisplayScenes) {
                  const targetStep = playTourDisplayScenes[index];
                  if (targetStep && targetStep.originalId) {
                    handleSceneChange(targetStep.originalId);
                    setCurrentPlayTourSceneIndex(index);
                    playTourProgressRef.current = 0;
                  }
                } else {
                  handleSceneChangeByIndex(index);
                }
              }}
              restartTrigger={restartTrigger}
              isOverlayModalOpen={showOverlayDialog || showHotspotDialog || isInfoModalOpen}
            />
          </div>
        </div>
      ) : (
        <>
          {/* Sidebar Toggle Button - Only show when sidebar is closed */}
          {!sidebarOpen && (
            <div className="absolute left-2 top-2 z-40 flex items-center gap-2">
              <button
                onClick={() => setSidebarOpen(!sidebarOpen)}
                className="bg-white rounded-lg shadow-lg p-3 hover:bg-gray-50 transition-colors cursor-pointer"
                title="Open sidebar"
              >
                <svg
                  className="w-5 h-5 text-gray-700 cursor-pointer"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  {/* Hamburger menu icon */}
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
            </div>
          )}

          {/* Play Tours Button - Always visible, slides with sidebar */}
          <div className={`absolute top-2 z-40 transition-all duration-300 ${sidebarOpen ? 'left-80 ml-4' : 'left-16 ml-2'
            }`}>
            <button
              onClick={() => {
                setEditPanel('playTours');
                // Ensure plain edit mode is off so the bottom panel doesn't pop up
                setIsEditMode(false);
              }}
              className="flex items-center gap-2 bg-white rounded-lg shadow-lg px-4 py-3 hover:bg-gray-50 transition-colors cursor-pointer"
              title="Manage Play Tours"
            >
              <span className="text-xl">🎬</span>
              <span className="font-semibold text-gray-800">Play Tours</span>
            </button>
          </div>

          {/* Left Sidebar - Scene Navigation */}
          <div className={`absolute left-0 top-0 bottom-0 z-50 transition-all duration-300 ease-in-out ${sidebarOpen ? 'w-80 opacity-100' : 'w-0 opacity-0 pointer-events-none'
            }`}>
            <div className="bg-white shadow-xl h-full flex flex-col overflow-hidden rounded-r-lg">
              {/* Header */}
              <div className="p-4 border-b border-gray-200 flex-shrink-0">
                <div className="flex items-start justify-between">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-1">
                      <h3 className="text-lg font-semibold text-gray-900">Scenes</h3>
                      <div className="flex items-center gap-2">
                        <div className="text-xs text-gray-500 bg-gray-100 px-2.5 py-1 rounded font-medium">
                          {scenes.length} scenes
                        </div>
                        {/* Close Sidebar Button - Top Right */}
                        <button
                          onClick={() => setSidebarOpen(false)}
                          className="p-2 hover:bg-gray-100 bg-gray-50 rounded-lg transition-colors shadow-sm"
                          title="Close sidebar"
                        >
                          <svg
                            className="w-5 h-5 text-gray-700 hover:text-gray-800 cursor-pointer"
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                          >
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                          </svg>
                        </button>
                      </div>
                    </div>
                    <div className="mt-1">
                      <p className="text-sm text-gray-500">Click to navigate between scenes</p>
                    </div>

                    {/* Status Indicators */}
                    {isClient && (
                      <div className="flex gap-2 mt-3">
                        {isAutoplay && (
                          <span className="text-xs bg-blue-600 text-white px-2 py-1 rounded flex items-center gap-1">
                            <span className="animate-pulse">●</span>
                            Auto-rotating
                          </span>
                        )}
                        {isAudioPlaying && (
                          <span className="text-xs bg-green-600 text-white px-2 py-1 rounded flex items-center gap-1">
                            <span className="animate-pulse">♪</span>
                            Audio playing
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Scenes List */}
              <div
                className="flex-1 overflow-y-auto p-4 space-y-3"
                onScroll={(e) => {
                  const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
                  if (scrollHeight - scrollTop <= clientHeight + 50) {
                    if (currentPage < totalPages && !loadingMore) {
                      onPageChange(currentPage + 1);
                    }
                  }
                }}
              >
                {scenes.map((scene, index) => (
                  <div
                    key={scene.id}
                    onClick={() => handleSceneChange(scene.id)}
                    className={`relative cursor-pointer rounded-lg border-2 transition-all duration-200 ${scene.id === currentSceneId
                      ? 'border-blue-500 bg-blue-50 shadow-md'
                      : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50 hover:shadow-sm'
                      } ${isTransitioning && scene.id === currentSceneId ? 'opacity-50' : ''}`}
                  >
                    {/* Scene Thumbnail */}
                    <div className="aspect-video bg-gray-100 rounded-t-lg overflow-hidden relative">
                      {scene.src_original_url ? (
                        <img
                          src={(() => {
                            // 1. Try manifest preview first (most reliable)
                            if (scene.tiles_manifest) {
                              try {
                                const manifest = typeof scene.tiles_manifest === 'string'
                                  ? JSON.parse(scene.tiles_manifest)
                                  : scene.tiles_manifest;
                                if (manifest.preview) return manifest.preview;
                              } catch (e) {
                              }
                            }
                            // 2. Try thumb convention
                            return scene.src_original_url.replace(/\.(jpg|jpeg|png)$/i, '_thumb.$1');
                          })()}
                          alt={scene.name}
                          className="w-full h-full object-cover"
                          loading="lazy"
                          onError={(e) => {
                            const img = e.currentTarget;
                            const currentSrc = img.src;

                            if (!img.dataset.fallbackState) {
                              img.dataset.fallbackState = 'thumb_failed';
                              // If we started with manifest/thumb and it failed, try standardized tiles path
                              img.src = `${R2_PUBLIC_URL}/scenes/${scene.id}/tiles/preview.jpg`;
                            } else if (img.dataset.fallbackState === 'thumb_failed') {
                              img.dataset.fallbackState = 'tiles_preview_failed';
                              // Try root preview path (legacy/simple upload)
                              img.src = `${R2_PUBLIC_URL}/scenes/${scene.id}/preview.jpg`;
                            } else if (img.dataset.fallbackState === 'tiles_preview_failed') {
                              img.dataset.fallbackState = 'root_preview_failed';
                              // Final resort: Original image (heavy)
                              img.src = scene.src_original_url || '';
                            } else {
                              // Everything failed
                              img.style.display = 'none';
                              const placeholder = img.parentElement?.querySelector('.placeholder-icon');
                              if (placeholder) (placeholder as HTMLElement).style.display = 'flex';
                            }
                          }}
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-gray-400 placeholder-icon">
                          <svg className="w-12 h-12" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                          </svg>
                        </div>
                      )}

                      {/* Scene number badge */}
                      <div className="absolute top-2 left-2 bg-black bg-opacity-60 text-white text-xs px-2 py-1 rounded">
                        {index + 1}
                      </div>
                    </div>

                    {/* Scene Info */}
                    <div className="p-3">
                      <div className="flex items-center justify-between">
                        <div className="flex-1 min-w-0">
                          <h4 className="font-medium text-gray-900 truncate">{scene.name}</h4>
                          <p className="text-xs text-gray-500">Scene {index + 1}</p>
                        </div>
                        {scene.id === currentSceneId && (
                          <div className="flex items-center text-blue-600 ml-2">
                            <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                            </svg>
                          </div>
                        )}
                      </div>

                      {/* Hotspot and Overlay counts for this scene */}
                      <div className="mt-2 flex items-center gap-4 text-xs text-gray-500">
                        <div className="flex items-center">
                          <svg className="w-3 h-3 mr-1" fill="currentColor" viewBox="0 0 20 20">
                            <path fillRule="evenodd" d="M5.05 4.05a7 7 0 119.9 9.9L10 18.9l-4.95-4.95a7 7 0 010-9.9zM10 11a2 2 0 100-4 2 2 0 000 4z" clipRule="evenodd" />
                          </svg>
                          {hotspots.filter(h => h.scene_id === scene.id).length} hotspots
                        </div>
                        <div className="flex items-center">
                          <svg className="w-3 h-3 mr-1" fill="currentColor" viewBox="0 0 20 20">
                            <path fillRule="evenodd" d="M3 4a1 1 0 011-1h12a1 1 0 011 1v2a1 1 0 01-1 1H4a1 1 0 01-1-1V4zM3 10a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H4a1 1 0 01-1-1v-6zM14 9a1 1 0 00-1 1v6a1 1 0 001 1h2a1 1 0 001-1v-6a1 1 0 00-1-1h-2z" clipRule="evenodd" />
                          </svg>
                          {overlays.filter(o => o.scene_id === scene.id).length} overlays
                        </div>
                      </div>
                    </div>
                  </div>
                ))}

                {loadingMore && (
                  <div className="py-4 flex justify-center">
                    <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600"></div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Placement banner: shown while choosing where a new hotspot/overlay goes */}
          {placing && isEditMode && (
            <div className="absolute top-4 left-1/2 -translate-x-1/2 z-[60] flex flex-wrap items-center justify-center gap-2 max-w-[calc(100%-2rem)] rounded-xl bg-gray-900/90 text-white px-4 py-2.5 shadow-xl backdrop-blur">
              <span className="text-sm font-medium">
                Click on the panorama where the {placing === 'overlays' ? 'overlay' : 'hotspot'} should go
              </span>
              <button
                onClick={() => handleHotspotCreate(currentCamera.yaw, currentCamera.pitch)}
                className="px-3 py-1 rounded-lg text-xs font-semibold bg-white text-gray-900 hover:bg-gray-100 cursor-pointer"
              >
                Place at center
              </button>
              <button
                onClick={() => setPlacing(null)}
                className="px-3 py-1 rounded-lg text-xs font-semibold bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                Cancel (Esc)
              </button>
            </div>
          )}

          {/* Center crosshair so "Place at center" is predictable */}
          {placing && isEditMode && (
            <div className="pointer-events-none absolute inset-0 z-[55] flex items-center justify-center">
              <div className="w-8 h-8 rounded-full border-2 border-white shadow-[0_0_0_2px_rgba(0,0,0,0.35)]" />
            </div>
          )}

          {/* Edit Controls Panel - Responsive to sidebar */}
          <div className={`absolute bottom-4 left-2 z-50 transition-all duration-300 ${sidebarOpen ? 'ml-80 pl-2' : 'ml-0'
            }`}>
            {/* Editor Controls Toggle Button (when closed) */}
            <div className={`absolute bottom-0 left-0 transition-all duration-300 transform ${!isEditMode
              ? 'opacity-100 scale-100 translate-y-0'
              : 'opacity-0 scale-90 translate-y-4 pointer-events-none'
              }`}>
              <button
                onClick={() => setIsEditMode(true)}
                className="bg-white rounded-full p-4 shadow-xl hover:bg-gray-50 transition-all duration-200 group border border-gray-100 cursor-pointer"
                title="Open Editor Controls"
              >
                <Pencil className="w-6 h-6 text-gray-700 group-hover:text-blue-600 transition-colors" />
              </button>
            </div>

            {/* Full Editor Panel (when open) */}
            <div
              className={`bg-white rounded-lg shadow-xl p-4 transition-all duration-300 transform origin-bottom ${isEditMode && editPanel !== 'playTours'
                ? 'opacity-100 translate-y-0 scale-100'
                : 'opacity-0 translate-y-8 scale-95 pointer-events-none absolute bottom-0 left-0'
                }`}
              style={{ width: '320px' }}
            >
              {/* Edit Mode Header */}
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold text-gray-900">Edit this scene</h3>
                <button
                  onClick={() => setIsEditMode(false)}
                  className="px-3 py-1 rounded-lg text-sm font-medium transition-colors cursor-pointer bg-gray-100 text-gray-700 hover:bg-gray-200"
                  title="Close the editor"
                >
                  Done
                </button>
              </div>

              {/* Starting View: capture the current camera angle from the viewer */}
              <div className="mb-4 p-3 rounded-lg border border-gray-200 bg-gray-50">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium text-gray-900">Starting view</span>
                  <span className="text-xs text-gray-500 font-mono">
                    {Math.round(currentCamera.yaw)}° / {Math.round(currentCamera.pitch)}° · {Math.round(currentCamera.fov)} fov
                  </span>
                </div>
                <p className="text-xs text-gray-600 mb-2">
                  Rotate and zoom the view, then capture it. Visitors will see this angle when the scene opens.
                </p>
                <button
                  onClick={handleSetStartingView}
                  disabled={savingView || !currentScene}
                  className="w-full px-3 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {savingView
                    ? 'Saving…'
                    : viewSavedSceneId === currentScene?.id
                      ? '✓ Starting view saved'
                      : '📷 Set current view as starting view'}
                </button>
              </div>


              {/* Edit Type Selector */}
              <div className="flex gap-2 mb-4">
                <button
                  onClick={() => setEditPanel('hotspots')}
                  className={`flex-1 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-200 cursor-pointer border-2 ${editPanel === 'hotspots'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-md'
                    : 'bg-white text-gray-700 border-gray-200 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700'
                    }`}
                >
                  🔥 Hotspots ({hotspots.filter(h => h.scene_id === currentSceneId).length})
                </button>
                <button
                  onClick={() => setEditPanel('overlays')}
                  className={`flex-1 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-200 cursor-pointer border-2 ${editPanel === 'overlays'
                    ? 'bg-purple-600 text-white border-purple-600 shadow-md'
                    : 'bg-white text-gray-700 border-gray-200 hover:bg-purple-50 hover:border-purple-300 hover:text-purple-700'
                    }`}
                >
                  ✨ Overlays ({overlays.filter(o => o.scene_id === currentSceneId).length})
                </button>
              </div>

              {/* Add button: starts placement mode */}
              {editPanel !== 'playTours' && (
                <div className="mb-4">
                  <button
                    onClick={() => (placing ? setPlacing(null) : startPlacing(editPanel === 'overlays' ? 'overlays' : 'hotspots'))}
                    className={`w-full px-3 py-2.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${placing
                      ? 'bg-gray-100 text-gray-800 hover:bg-gray-200'
                      : editPanel === 'overlays'
                        ? 'bg-purple-600 text-white hover:bg-purple-700'
                        : 'bg-blue-600 text-white hover:bg-blue-700'
                      }`}
                  >
                    {placing ? 'Cancel placing' : editPanel === 'overlays' ? '+ Add overlay' : '+ Add hotspot'}
                  </button>
                  <p className="mt-1.5 text-xs text-gray-500">
                    {editPanel === 'overlays'
                      ? 'Overlays show text, images, video or 3D models in the scene.'
                      : 'Hotspots link to another scene or show info when clicked.'}
                    {' '}Shortcut: <kbd className="px-1 bg-gray-100 rounded border text-gray-700">Shift</kbd> + click.
                  </p>
                </div>
              )}

              {/* Hotspots List */}
              {editPanel === 'hotspots' && (
                <div>
                  <h4 className="text-sm font-semibold mb-2 text-gray-900">Current Hotspots ({hotspots.filter(h => h.scene_id === currentSceneId).length})</h4>
                  <div className="max-h-32 overflow-y-auto space-y-1">
                    {hotspots
                      .filter(h => h.scene_id === currentSceneId)
                      .map(hotspot => {
                        let displayLabel: string = hotspot.kind;
                        let targetScene = null;

                        try {
                          const payload = JSON.parse(hotspot.payload || '{}');

                          // Check if there's a custom label in the payload
                          if (payload.label) {
                            displayLabel = payload.label;
                          } else if (hotspot.kind === 'navigation' && payload.targetSceneId) {
                            // Find target scene and create "Go to [scene name]" label
                            targetScene = scenes.find(s => s.id === payload.targetSceneId);
                            if (targetScene) {
                              displayLabel = `Go to ${targetScene.name}`;
                            }
                          } else if (hotspot.kind === 'info' && payload.infoText) {
                            // For info hotspots, show truncated info text
                            displayLabel = payload.infoText.length > 20
                              ? `${payload.infoText.substring(0, 20)}...`
                              : payload.infoText;
                          } else if (hotspot.kind === 'link' && payload.url) {
                            // For link hotspots, show domain name
                            try {
                              const urlObj = new URL(payload.url);
                              displayLabel = `Link to ${urlObj.hostname}`;
                            } catch {
                              displayLabel = 'External Link';
                            }
                          }
                        } catch {
                          // Fallback to target scene name if payload parsing fails
                          if (hotspot.kind === 'navigation' && hotspot.target_scene_id) {
                            targetScene = scenes.find(s => s.id === hotspot.target_scene_id);
                            if (targetScene) {
                              displayLabel = `Go to ${targetScene.name}`;
                            }
                          }
                        }

                        const isEditing = editingHotspot === hotspot.id;

                        return (
                          <div key={hotspot.id} className="p-3 bg-gradient-to-r from-blue-50 to-cyan-50 border border-blue-200 rounded-lg text-sm text-gray-700 hover:shadow-sm transition-all duration-200">
                            <div className="flex items-center justify-between">
                              <span className="truncate flex items-center gap-2">
                                <span className="text-lg">
                                  {hotspot.kind === 'navigation' && '🔄'}
                                  {hotspot.kind === 'info' && 'ℹ️'}
                                  {hotspot.kind === 'link' && '🔗'}
                                </span>
                                <span className="font-medium">{displayLabel}</span>
                                {/* Save indicator */}
                                {hotspot.id && pendingSaves.has(hotspot.id) && (
                                  <span className="flex items-center gap-1 text-xs text-blue-600">
                                    <svg className="animate-spin h-3 w-3" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                    </svg>
                                    Saving...
                                  </span>
                                )}
                              </span>
                              <div className="flex items-center gap-1">
                                {hotspot?.id && (
                                  <>
                                    <button
                                      onClick={() => {
                                        if (isEditing) {
                                          // Trigger immediate update on close
                                          const finalYaw = parseFloat(editingYaw);
                                          const finalPitch = parseFloat(editingPitch);
                                          if (!isNaN(finalYaw) && !isNaN(finalPitch) && hotspot.id) {
                                            const updatedHotspot = {
                                              ...hotspot,
                                              yaw: finalYaw,
                                              pitch: finalPitch
                                            };
                                            // Cancel any pending debounced calls to avoid double-firing or race conditions

                                            // Call API immediately
                                            updateHotspotAPI(updatedHotspot);
                                          }
                                          setEditingHotspot(null);
                                        } else {
                                          setEditingHotspot(hotspot.id || null);
                                          setEditingPitch((hotspot.pitch || 0).toFixed(2));
                                          setEditingYaw((hotspot.yaw || 0).toFixed(2));
                                        }
                                      }}
                                      className="text-blue-500 hover:text-blue-700 hover:bg-blue-100 cursor-pointer flex items-center justify-center w-8 h-8 rounded-full transition-all duration-200"
                                      title={isEditing ? "Close editor" : "Edit coordinates"}
                                    >
                                      {isEditing ? '✓' : '✏️'}
                                    </button>
                                    <button
                                      onClick={() => deleteHotspot(hotspot.id ?? '')}
                                      disabled={deletingHotspotId === hotspot.id}
                                      className="text-red-500 hover:text-red-700 hover:bg-red-100 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center w-8 h-8 rounded-full transition-all duration-200"
                                      title="Delete hotspot"
                                    >
                                      {deletingHotspotId === hotspot.id ? (
                                        <svg className="animate-spin h-3 w-3 text-red-500" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                        </svg>
                                      ) : (
                                        '✕'
                                      )}
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>

                            {/* Coordinate Editor */}
                            {isEditing && (
                              <div className="mt-3 p-3 bg-white rounded-lg border border-blue-300">
                                <div className="grid grid-cols-2 gap-3">
                                  <div>
                                    <label className="block text-xs font-medium text-gray-700 mb-1">Yaw (°)</label>
                                    <input
                                      type="number"
                                      value={editingYaw}
                                      onChange={(e) => {
                                        setEditingYaw(e.target.value);
                                        // Update hotspot immediately for real-time feedback
                                        const yawValue = parseFloat(e.target.value);
                                        if (!isNaN(yawValue)) {
                                          updateHotspotCoordinates(hotspot.id!, yawValue, hotspot.pitch || 0);
                                        }
                                      }}
                                      className="w-full px-2 py-1 text-sm border border-gray-300 rounded focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                      step="0.1"
                                      min="-180"
                                      max="180"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-xs font-medium text-gray-700 mb-1">Pitch (°)</label>
                                    <input
                                      type="number"
                                      value={editingPitch}
                                      onChange={(e) => {
                                        setEditingPitch(e.target.value);
                                        // Update hotspot immediately for real-time feedback
                                        const pitchValue = parseFloat(e.target.value);
                                        if (!isNaN(pitchValue)) {
                                          updateHotspotCoordinates(hotspot.id!, hotspot.yaw || 0, pitchValue);
                                        }
                                      }}
                                      className="w-full px-2 py-1 text-sm border border-gray-300 rounded focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                      step="0.1"
                                      min="-90"
                                      max="90"
                                    />
                                  </div>
                                </div>
                                <div className="mt-2 text-xs text-gray-500">
                                  <div>Horizontal: -180° to 180°</div>
                                  <div>Vertical: -90° (down) to 90° (up)</div>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    {hotspots.filter(h => h.scene_id === currentSceneId).length === 0 && (
                      <div className="text-center py-6">
                        <div className="text-4xl mb-2">🔥</div>
                        <p className="text-gray-500 text-sm font-medium">No hotspots yet</p>
                        <p className="text-gray-400 text-xs mt-1">Add navigation points to connect scenes</p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Overlays List */}
              {editPanel === 'overlays' && (
                <div>
                  <h4 className="text-sm font-semibold mb-2 text-gray-900">Current Overlays ({overlays.filter(o => o.scene_id === currentSceneId).length})</h4>
                  <div className="max-h-32 overflow-y-auto space-y-1">
                    {overlays
                      .filter(o => o.scene_id === currentSceneId)
                      .map(overlay => {
                        let displayLabel: string = overlay.kind;

                        try {
                          const payload = JSON.parse(overlay.payload || '{}');

                          if (payload.text) {
                            displayLabel = payload.text.length > 20
                              ? `${payload.text.substring(0, 20)}...`
                              : payload.text;
                          } else if (overlay.kind === 'image' && payload.imageName) {
                            displayLabel = payload.imageName;
                          } else if (overlay.kind === 'video' && payload.videoUrl) {
                            displayLabel = 'Video content';
                          } else {
                            displayLabel = `${overlay.kind} overlay`;
                          }
                        } catch {
                          displayLabel = `${overlay.kind} overlay`;
                        }

                        return (
                          <div key={overlay.id} className="flex items-center justify-between p-3 bg-gradient-to-r from-purple-50 to-pink-50 border border-purple-200 rounded-lg text-sm text-gray-700 hover:shadow-sm transition-all duration-200">
                            <span className="truncate flex items-center gap-2">
                              <span className="text-lg">
                                {overlay.kind === 'text' && '📝'}
                                {overlay.kind === 'image' && '🖼️'}
                                {overlay.kind === 'video' && '🎥'}
                                {overlay.kind === 'badge' && '🏷️'}
                                {overlay.kind === 'html' && '🌐'}
                                {overlay.kind === 'tooltip' && '💬'}
                              </span>
                              <span className="font-medium">{displayLabel}</span>
                            </span>
                            {overlay?.id && (
                              <button
                                onClick={() => handleOverlayDeleted(overlay.id ?? '')}
                                disabled={deletingOverlayId === overlay.id}
                                className="text-red-500 hover:text-red-700 hover:bg-red-100 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center w-8 h-8 rounded-full transition-all duration-200"
                                title="Delete overlay"
                              >
                                {deletingOverlayId === overlay.id ? (
                                  <svg className="animate-spin h-3 w-3 text-red-500" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                  </svg>
                                ) : (
                                  '✕'
                                )}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    {overlays.filter(o => o.scene_id === currentSceneId).length === 0 && (
                      <div className="text-center py-6">
                        <div className="text-4xl mb-2">✨</div>
                        <p className="text-gray-500 text-sm font-medium">No overlays yet</p>
                        <p className="text-gray-400 text-xs mt-1">Add your first overlay to enhance this scene</p>
                      </div>
                    )}
                  </div>
                </div>
              )}



            </div>

          </div>

          {/* Scene selector */}
          {/* <div className="absolute top-4 right-4 z-30">
        <div className="bg-white rounded-lg shadow-lg p-3">
          <label className="text-xs font-medium text-gray-600 block mb-1">Current Scene</label>
          <select
            value={currentSceneId}
            onChange={(e) => handleSceneChange(e.target.value)}
            className="px-3 py-2 bg-gray-50 text-gray-900 rounded border border-gray-200 font-medium"
          >
            {scenes.map(scene => (
              <option key={scene.id} value={scene.id}>
                {scene.name}
              </option>
            ))}
          </select>
        </div>
      </div> */}

          {/* Top Right Controls - Only show when not in viewer fullscreen */}
          {!isViewerFullscreen && (
            <div className="absolute top-4 right-4 z-30">
              {/* Consolidated Controls Container */}
              <div className="bg-white rounded-lg shadow-lg p-2">
                <div className="flex items-center gap-2">
                  {/* Play Tour Selection - Commented out as requested */}
                  {/* {playTours.length > 0 && (
                    <>
                      <select
                        value={selectedPlayTourId || ''}
                        onChange={(e) => setSelectedPlayTourId(e.target.value || null)}
                        className="px-3 py-2 bg-gray-50 text-gray-900 rounded border border-gray-200 text-sm font-medium cursor-pointer"
                      >
                        <option value="">Select Play Tour...</option>
                        {playTours.map(playTour => (
                          <option key={playTour.id} value={playTour.id}>
                            🎬 {playTour.name}
                          </option>
                        ))}
                      </select>
                      {selectedPlayTourId && (
                        <button
                          onClick={() => setIsPlayingTour(!isPlayingTour)}
                          className={`px-3 py-2 rounded text-sm font-medium transition-colors cursor-pointer ${isPlayingTour
                            ? 'bg-red-600 text-white hover:bg-red-700'
                            : 'bg-green-600 text-white hover:bg-green-700'
                            }`}
                          title={isPlayingTour ? 'Stop Play Tour' : 'Start Play Tour'}
                        >
                          {isPlayingTour ? '⏹ Stop' : '▶ Play'}
                        </button>
                      )}
                    </>
                  )} */}

                  {/* Audio & Autoplay Controls */}
                  {/* Autoplay Control */}
                  {/* <button
                    onClick={toggleAutoplay}
                    className={`p-2 rounded transition-colors flex items-center gap-1 cursor-pointer ${isAutoplay
                      ? 'bg-blue-600 text-white hover:bg-blue-700'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                      }`}
                    title={isAutoplay ? 'Pause Auto-rotation' : 'Start Auto-rotation'}
                  >
                    {isAutoplay ? '⏸' : '▶'}
                    <span className="text-xs hidden sm:inline">Auto</span>
                  </button> */}

                  {/* Audio Controls - Always show since we have default audio */}
                  {isClient && (
                    <>
                      <button
                        onClick={toggleAudio}
                        disabled={isAudioLoading}
                        className={`p-2 rounded transition-colors flex items-center ${isAudioLoading
                          ? 'bg-blue-100 text-blue-600 cursor-not-allowed'
                          : isAudioPlaying
                            ? 'bg-green-600 text-white hover:bg-green-700 cursor-pointer'
                            : 'bg-gray-100 text-gray-700 hover:bg-gray-200 cursor-pointer'
                          }`}
                        title={
                          isAudioLoading
                            ? 'Loading audio...'
                            : isAudioPlaying
                              ? 'Pause Background Audio'
                              : 'Play Background Audio'
                        }
                      >
                        {isAudioLoading ? '' : isAudioPlaying ? '⏸' : '🎵'}
                        <span className="text-xs hidden sm:inline ml-1">
                          {isAudioLoading ? 'Loading...' : 'Audio'}
                        </span>
                      </button>

                      <button
                        onClick={() => {
                          setShowAudioSettings(true);
                          setNewAudioUrl(tour.background_audio_url || '');
                        }}
                        disabled={isAudioLoading}
                        className={`p-2 rounded transition-colors ${isAudioLoading
                          ? 'bg-gray-50 text-gray-400 cursor-not-allowed'
                          : 'bg-gray-100 text-gray-700 hover:bg-gray-200 cursor-pointer'
                          }`}
                        title={isAudioLoading ? 'Loading audio...' : 'Audio Settings'}
                      >
                        ⚙️
                      </button>
                    </>
                  )}

                  {/* Fullscreen Toggle */}
                  <button
                    onClick={toggleViewerFullscreen}
                    className="p-2 hover:bg-gray-100 transition-colors rounded cursor-pointer flex items-center justify-center"
                    title="Enter fullscreen viewer"
                  >
                    <svg className="w-5 h-5 text-gray-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
                    </svg>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Audio Error Display*/}
          {!isViewerFullscreen && isClient && audioError && (
            <div className="absolute top-4 right-4 z-40 mt-20">
              <div className={`text-white px-3 py-2 rounded text-xs max-w-xs ${audioError.includes('successfully') || audioError.includes('extracted') || audioError.includes('✓ Audio ready')
                ? 'bg-green-600'
                : audioError.includes('Extracting') || audioError.includes('Loading')
                  ? 'bg-blue-600'
                  : 'bg-amber-600'
                }`}>
                <div className="font-medium mb-1">
                  {audioError.includes('successfully') || audioError.includes('extracted') || audioError.includes('✓ Audio ready') ? '✓ Success:' :
                    audioError.includes('Extracting') || audioError.includes('Loading') ? '⏳ Processing:' :
                      '⚠️ Audio Issue:'}
                </div>
                <div>{audioError}</div>
                {audioError.includes('sharing') && !audioError.includes('successfully') && !audioError.includes('✓ Audio ready') && (
                  <div className="mt-2 text-xs opacity-90">
                    💡 Use audio.com, jumpshare.com, or direct audio URLs
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Error notification */}
          {error && (
            <div className="absolute top-20 left-1/2 transform -translate-x-1/2 z-40">
              <div className="bg-red-500 text-white px-4 py-2 rounded-lg shadow-lg flex items-center gap-2">
                <span>⚠️</span>
                <span>{error}</span>
                <button
                  onClick={() => setError(null)}
                  className="ml-2 text-white hover:text-gray-200"
                >
                  ✕
                </button>
              </div>
            </div>
          )}

          {/* Hotspot creation dialog */}
          {showHotspotDialog && (
            <div className="absolute inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[100]">
              <div className="bg-white rounded-lg p-6 max-w-md w-full mx-4">
                <h3 className="text-lg font-bold mb-4 text-gray-900">Create Hotspot</h3>

                {/* Hotspot Type Selector */}
                <div className="mb-4">
                  <label className="block text-sm font-medium mb-2 text-gray-900">
                    Hotspot Type
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      onClick={() => setHotspotType('navigation')}
                      className={`px-3 py-2 rounded border text-sm font-medium transition-colors cursor-pointer ${hotspotType === 'navigation'
                        ? 'border-blue-500 bg-blue-50 text-blue-700'
                        : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
                        }`}
                    >
                      🔄 Navigation
                    </button>
                    <button
                      onClick={() => setHotspotType('info')}
                      className={`px-3 py-2 rounded border text-sm font-medium transition-colors cursor-pointer ${hotspotType === 'info'
                        ? 'border-blue-500 bg-blue-50 text-blue-700'
                        : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
                        }`}
                    >
                      ℹ️ Info
                    </button>
                    <button
                      onClick={() => setHotspotType('link')}
                      className={`px-3 py-2 rounded border text-sm font-medium transition-colors cursor-pointer ${hotspotType === 'link'
                        ? 'border-blue-500 bg-blue-50 text-blue-700'
                        : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
                        }`}
                    >
                      🔗 Link
                    </button>
                  </div>
                </div>

                {/* Dynamic content based on type */}
                {hotspotType === 'navigation' && (
                  <>
                    <div className="mb-4">
                      <label className="block text-sm font-medium mb-2 text-gray-900">
                        Target Scene
                      </label>
                      <TargetSceneSelect
                        scenes={scenes}
                        value={selectedTargetScene}
                        onChange={setSelectedTargetScene}
                        excludeSceneId={currentSceneId}
                        currentPage={currentPage}
                        totalPages={totalPages}
                        totalScenes={totalScenes}
                        onPageChange={onPageChange}
                        loadingMore={loadingMore}
                      />
                    </div>

                    {/* Transition Direction Selector */}
                    <div className="mb-4">
                      <label className="block text-sm font-medium mb-2 text-gray-900">
                        Transition Direction
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {['forward', 'backward', 'left', 'right', 'up', 'down'].map((dir) => (
                          <button
                            key={dir}
                            onClick={() => setTransitionDirection(dir)}
                            className={`px-2 py-2 rounded border text-xs font-medium capitalize transition-colors cursor-pointer ${transitionDirection === dir
                              ? 'border-blue-500 bg-blue-50 text-blue-700'
                              : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
                              }`}
                          >
                            {dir === 'forward' && '⬆️'}
                            {dir === 'backward' && '⬇️'}
                            {dir === 'left' && '⬅️'}
                            {dir === 'right' && '➡️'}
                            {dir === 'up' && '↗️'}
                            {dir === 'down' && '↙️'}
                            {' ' + dir}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                {hotspotType === 'info' && (
                  <div className="mb-4">
                    <label className="block text-sm font-medium mb-2 text-gray-900">
                      Information Text
                    </label>
                    <textarea
                      value={infoText}
                      onChange={(e) => setInfoText(e.target.value)}
                      placeholder="Enter information to display..."
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg h-24 resize-none text-gray-900"
                    />
                  </div>
                )}

                {hotspotType === 'link' && (
                  <div className="mb-4">
                    <label className="block text-sm font-medium mb-2 text-gray-900">
                      External URL
                    </label>
                    <input
                      type="url"
                      value={linkUrl}
                      onChange={(e) => setLinkUrl(e.target.value)}
                      placeholder="https://example.com"
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-gray-900"
                    />
                  </div>
                )}

                <div className="mb-4 p-3 bg-blue-50 border border-blue-200 rounded">
                  <p className="text-sm text-gray-900 font-medium">
                    <strong>Position:</strong> Yaw {pendingHotspot?.yaw.toFixed(1)}°, Pitch {pendingHotspot?.pitch.toFixed(1)}°
                  </p>
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={createHotspot}
                    disabled={
                      isLoading ||
                      (hotspotType === 'navigation' && !selectedTargetScene) ||
                      (hotspotType === 'info' && !infoText.trim()) ||
                      (hotspotType === 'link' && !linkUrl.trim())
                    }
                    className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2"
                  >
                    {isLoading ? (
                      <>
                        <svg className="animate-spin h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        Creating...
                      </>
                    ) : (
                      'Create Hotspot'
                    )}
                  </button>
                  <button
                    onClick={() => {
                      setShowHotspotDialog(false);
                      setPendingHotspot(null);
                      setSelectedTargetScene('');
                      setHotspotType('navigation');
                      setInfoText('');
                      setLinkUrl('');
                    }}
                    disabled={isLoading}
                    className="flex-1 px-4 py-2 bg-gray-300 text-gray-800 rounded-lg hover:bg-gray-400 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Audio Settings Dialog */}
          {showAudioSettings && (
            <div className="absolute inset-0 bg-black bg-opacity-50 flex items-center justify-center z-40">
              <div className="bg-white rounded-lg p-6 max-w-md w-full mx-4">
                <h3 className="text-lg font-bold mb-4 text-gray-900">Audio Settings</h3>

                <div className="mb-4">
                  <label className="block text-sm font-medium mb-2 text-gray-900">
                    Background Audio URL
                  </label>
                  <input
                    type="url"
                    value={newAudioUrl}
                    onChange={(e) => setNewAudioUrl(e.target.value)}
                    placeholder="https://audio.com/your-audio-link or direct audio URL"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-gray-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                  <p className="mt-2 text-xs text-gray-600">
                    💡 Supports audio.com, jumpshare.com, or direct audio file URLs. Leave empty for default background music.
                  </p>
                </div>

                {tour.background_audio_url && (
                  <div className="mb-4 p-3 bg-blue-50 border border-blue-200 rounded">
                    <p className="text-sm text-gray-900 font-medium mb-1">Current Audio:</p>
                    <p className="text-xs text-gray-600 break-all">{tour.background_audio_url}</p>
                  </div>
                )}

                <div className="flex gap-2">
                  <button
                    onClick={handleAudioUpdate}
                    disabled={isUpdatingAudio}
                    className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2"
                  >
                    {isUpdatingAudio ? (
                      <>
                        <svg className="animate-spin h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        Updating...
                      </>
                    ) : (
                      'Update Audio'
                    )}
                  </button>

                  {tour.background_audio_url && (
                    <button
                      onClick={handleRemoveAudio}
                      disabled={isUpdatingAudio}
                      className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2"
                      title="Remove audio and use default"
                    >
                      {isUpdatingAudio ? (
                        <>
                          <svg className="animate-spin h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                          </svg>
                          Removing...
                        </>
                      ) : (
                        'Remove'
                      )}
                    </button>
                  )}

                  <button
                    onClick={() => {
                      setShowAudioSettings(false);
                      setNewAudioUrl('');
                      setError(null);
                    }}
                    disabled={isUpdatingAudio}
                    className="px-4 py-2 bg-gray-300 text-gray-800 rounded-lg hover:bg-gray-400 disabled:opacity-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Overlay Creation Dialog */}
          {showOverlayDialog && pendingOverlay && (
            <div className="absolute inset-0 bg-black bg-opacity-50 flex items-center justify-center z-[100]">
              <div className="bg-white rounded-lg max-w-2xl w-full mx-4 max-h-[90vh] overflow-y-auto relative">
                {/* Close Button - Top Right */}
                <button
                  onClick={() => {
                    setShowOverlayDialog(false);
                    setPendingOverlay(null);
                  }}
                  className="absolute top-4 right-4 z-10 p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors cursor-pointer"
                  title="Close"
                >
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>

                {/* Modal Content */}
                <div className="p-6">
                  <OverlayEditor
                    sceneId={currentSceneId}
                    tourId={tour.id}
                    overlays={overlays.filter(o => o.scene_id === currentSceneId)}
                    pendingPosition={pendingOverlay}
                    onOverlayAdded={(overlay) => {
                      handleOverlayAdded(overlay);
                      setShowOverlayDialog(false);
                      setPendingOverlay(null);
                    }}
                    onOverlayDeleted={handleOverlayDeleted}
                    onOverlayUpdated={handleOverlayUpdated}
                    deletingOverlayId={deletingOverlayId}
                  />
                </div>
              </div>
            </div>
          )}
          {/* Play Tours Editor - Rendered outside of bottom controls for proper positioning */}
          {editPanel === 'playTours' && (
            <div className="fixed top-0 left-0 bottom-0 z-50 animate-in slide-in-from-left duration-300">
              <div className="flex bg-white h-full relative shadow-2xl">
                <div className="w-[400px] h-full overflow-y-auto bg-white border-r border-gray-200">
                  <PlayTourEditor
                    tourId={tour.id}
                    scenes={scenes}
                    isLoadingScenes={loadingMore || currentPage < totalPages}
                    currentYaw={currentCamera.yaw}
                    currentPitch={currentCamera.pitch}
                    currentFov={currentCamera.fov}
                    onPreviewScene={handlePreviewScene}
                    onPlaySceneAnimation={handlePlaySceneAnimation}
                    onPathPreview={setCameraPathPreview}
                    onPathDrawingChange={handlePathDrawingChange}
                    onClose={() => {
                      setEditPanel('hotspots');
                      setIsEditMode(false);
                    }}
                  />
                </div>
              </div>
            </div>
          )}
        </>
      )
      }

      {/* TheNimto Logo - Always visible in bottom right */}
      <div className="absolute bottom-1 right-4 z-30">
        <img
          src="/TheNimto.png"
          alt="TheNimto"
          className="h-30 w-auto opacity-100 transition-opacity duration-200"
        />
      </div>

    </div >
  );
}