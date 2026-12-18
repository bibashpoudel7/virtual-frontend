'use client';

import { Icon } from '@iconify/react';
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Tour, Scene, Hotspot, Overlay } from '@/types/tour';
import { createCameraPathPlayer } from '@/lib/camera-path';

const R2_PUBLIC_URL = process.env.NEXT_PUBLIC_R2_PUBLIC_URL || 'https://tour.thenimto.com';
import CubeMapViewer from '@/components/viewer/CubeMapViewer';
import PlayTourOverlay from '@/components/tours/PlayTourOverlay';
import IntroModelScreen from '@/components/viewer/IntroModelScreen';
import { getSceneThumbnail } from '@/lib/scene-thumbnail';
import { ChevronLeft, ChevronRight, Play, Maximize, Minimize, X, Share2, Volume2, VolumeX, Facebook, Twitter, Linkedin, Mail, Copy, Box } from 'lucide-react';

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

// Share Modal Component
const ShareModal = React.memo(({
  isOpen,
  onClose,
  tourName,
  tourUrl
}: {
  isOpen: boolean;
  onClose: () => void;
  tourName: string;
  tourUrl: string;
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(tourUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      console.error('Failed to copy:', error);
    }
  };

  const shareLinks = {
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(tourUrl)}`,
    twitter: `https://twitter.com/intent/tweet?url=${encodeURIComponent(tourUrl)}&text=${encodeURIComponent(`Check out this amazing virtual tour: ${tourName}`)}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(tourUrl)}`,
    pinterest: `https://pinterest.com/pin/create/button/?url=${encodeURIComponent(tourUrl)}&description=${encodeURIComponent(`Virtual Tour: ${tourName}`)}`,
    email: `mailto:?subject=${encodeURIComponent(`Virtual Tour: ${tourName}`)}&body=${encodeURIComponent(`Check out this amazing virtual tour: ${tourName}\n\n${tourUrl}`)}`
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl max-w-md w-full mx-4 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-200">
          <h3 className="text-xl font-semibold text-gray-900">Share</h3>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition-colors cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6">
          {/* Social Share Buttons */}
          <div className="flex justify-center gap-4 mb-6">
            <a
              href={shareLinks.facebook}
              target="_blank"
              rel="noopener noreferrer"
              className="w-12 h-12 bg-blue-50 hover:bg-blue-100 rounded-full flex items-center justify-center transition-colors group cursor-pointer"
              title="Share on Facebook"
            >
              <Facebook className="w-6 h-6 text-blue-600 group-hover:text-blue-700" />
            </a>
            <a
              href={shareLinks.twitter}
              target="_blank"
              rel="noopener noreferrer"
              className="w-12 h-12 bg-sky-50 hover:bg-sky-100 rounded-full flex items-center justify-center transition-colors group cursor-pointer"
              title="Share on Twitter"
            >
              <Twitter className="w-6 h-6 text-sky-500 group-hover:text-sky-600" />
            </a>
            <a
              href={shareLinks.linkedin}
              target="_blank"
              rel="noopener noreferrer"
              className="w-12 h-12 bg-blue-50 hover:bg-blue-100 rounded-full flex items-center justify-center transition-colors group cursor-pointer"
              title="Share on LinkedIn"
            >
              <Linkedin className="w-6 h-6 text-blue-700 group-hover:text-blue-800" />
            </a>
            <a
              href={shareLinks.pinterest}
              target="_blank"
              rel="noopener noreferrer"
              className="w-12 h-12 bg-red-50 hover:bg-red-100 rounded-full flex items-center justify-center transition-colors group cursor-pointer"
              title="Share on Pinterest"
            >
              <div className="w-6 h-6 bg-red-600 rounded-full flex items-center justify-center text-white text-xs font-bold group-hover:bg-red-700 transition-colors">
                P
              </div>
            </a>
            <a
              href={shareLinks.email}
              className="w-12 h-12 bg-amber-50 hover:bg-amber-100 rounded-full flex items-center justify-center transition-colors group cursor-pointer"
              title="Share via Email"
            >
              <Mail className="w-6 h-6 text-amber-600 group-hover:text-amber-700" />
            </a>
          </div>

          {/* URL Copy Section */}
          <div className="space-y-3">
            <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg">
              <input
                type="text"
                value={tourUrl}
                readOnly
                className="flex-1 bg-transparent text-sm text-gray-600 outline-none"
              />
              <button
                onClick={handleCopy}
                className={`px-4 py-2 rounded-lg font-medium transition-colors cursor-pointer ${copied
                  ? 'bg-green-100 text-green-700'
                  : 'bg-gray-900 text-white hover:bg-gray-800'
                  }`}
              >
                {copied ? 'Copied!' : 'COPY'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

ShareModal.displayName = 'ShareModal';

// Completely isolated progress bar that doesn't cause React re-renders
const ProgressBar = React.memo(({
  scenes,
  currentSceneIndex,
  isAutoplay,
  isTransitioning,
  onSceneChange,
  isOverlayModalOpen = false,
  segmentDuration = 12000, // Default 12s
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
  const pausedProgressRef = useRef<number>(forcedProgress || 0); // Track progress when paused
  const lastSceneIndexRef = useRef<number>(currentSceneIndex);
  const prevRestartTriggerRef = useRef<number>(restartTrigger || 0);

  // Sync with forced progress from parent
  useEffect(() => {
    if (forcedProgress > 0 && !isAutoplay) {
      pausedProgressRef.current = forcedProgress;
    }
  }, [forcedProgress, isAutoplay]);

  // Direct DOM manipulation for smooth progress without React re-renders
  useEffect(() => {
    // Reset progress when scene changes or restart is triggered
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
      // Resume from paused progress or start fresh
      startTimeRef.current = Date.now() - (pausedProgressRef.current * segmentDuration);

      const updateProgress = () => {
        if (!progressBarRef.current || isTransitioning) return;

        const elapsed = Date.now() - startTimeRef.current;
        const progress = Math.min(1, elapsed / segmentDuration);

        // Store current progress for potential pause
        pausedProgressRef.current = progress;

        // Find the current scene's progress bar and update it directly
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
      // When paused, keep the current progress visible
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
  }, [isAutoplay, isTransitioning, currentSceneIndex, scenes.length, isOverlayModalOpen, segmentDuration, restartTrigger]);

  if (scenes.length <= 1) return null;

  return (
    <div className="absolute bottom-0 left-0 right-0 p-4 z-40" ref={progressBarRef}>
      {/* Segmented Progress Bar with gaps */}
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
              {/* Background segment */}
              <div className="w-full h-1 bg-white/40 rounded-full overflow-hidden">
                {/* Progress fill */}
                <div
                  className={`progress-fill h-full rounded-full tour-progress-segment ${isCompleted || isCurrent
                    ? 'bg-red-500'
                    : 'bg-white/40'
                    }`}
                  style={{
                    width: isCompleted ? '100%' : '0%',
                    backgroundColor: isCompleted || isCurrent ? '#ef4444' : undefined
                  }}
                />
              </div>

              {/* Hover area */}
              <button
                onClick={() => onSceneChange(index)}
                disabled={isTransitioning}
                className="absolute inset-0 -top-2 -bottom-2 cursor-pointer disabled:cursor-not-allowed group"
                title={scene.name || `Scene ${index + 1}`}
              >
                {/* Hover effect overlay */}
                <div className="absolute inset-0 top-2 bottom-2 bg-red-400/30 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-200" />

                {/* Scene preview tooltip with image on hover */}
                <div className="absolute bottom-8 left-1/2 transform -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-all duration-300 delay-150 pointer-events-none z-50">
                  <div className="bg-black/90 backdrop-blur-sm rounded-lg overflow-hidden shadow-xl border border-white/20">
                    {/* Scene preview image */}
                    <div className="w-32 h-20 bg-gray-800 relative overflow-hidden">
                      {scene.src_original_url ? (
                        <img
                          src={scene.src_original_url}
                          alt={scene.name || `Scene ${index + 1}`}
                          className="w-full h-full object-cover scene-preview-image"
                          onError={(e) => {
                            // Try fallback sources
                            const img = e.target as HTMLImageElement;
                            if (!img.dataset.fallbackTried) {
                              img.dataset.fallbackTried = 'true';
                              const fallbackUrl = scene.src_original_url?.replace(/\.(jpg|jpeg|png)$/i, '_thumb.$1') ||
                                `${R2_PUBLIC_URL}/scenes/${scene.id}/preview.jpg`;
                              img.src = fallbackUrl;
                            } else {
                              img.style.display = 'none';
                              const placeholder = img.nextElementSibling as HTMLElement;
                              if (placeholder) placeholder.style.display = 'flex';
                            }
                          }}
                        />
                      ) : null}
                      {/* Fallback placeholder */}
                      <div
                        className="w-full h-full flex items-center justify-center text-white/60 text-xs"
                        style={{ display: scene.src_original_url ? 'none' : 'flex' }}
                      >
                        <div className="text-center">
                          <div className="w-8 h-8 mx-auto mb-1 bg-white/20 rounded flex items-center justify-center">
                            📷
                          </div>
                          Scene {index + 1}
                        </div>
                      </div>
                      {/* Scene number overlay */}
                      <div className="absolute top-1 right-1 bg-black/60 text-white text-xs px-1.5 py-0.5 rounded">
                        {index + 1}
                      </div>
                    </div>
                    {/* Scene name */}
                    <div className="px-3 py-2 text-white text-xs font-medium">
                      {scene.name || `Scene ${index + 1}`}
                    </div>
                  </div>
                  {/* Arrow pointing down */}
                  <div className="absolute top-full left-1/2 transform -translate-x-1/2 w-0 h-0 border-l-4 border-r-4 border-t-6 border-transparent border-t-black/90"></div>
                </div>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
});

ProgressBar.displayName = 'ProgressBar';

export default function PublicTourViewer() {
  const params = useParams();
  const router = useRouter();
  const [tour, setTour] = useState<Tour | null>(null);
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [allHotspots, setAllHotspots] = useState<Hotspot[]>([]);
  const [allOverlays, setAllOverlays] = useState<Overlay[]>([]);
  const [currentSceneIndex, setCurrentSceneIndex] = useState(0);
  const [isAutoplay, setIsAutoplay] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isEmbedded, setIsEmbedded] = useState(true);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [showRoomStrip, setShowRoomStrip] = useState(false);

  // Detect whether viewer is embedded in an iframe or accessed via /embed/<key>
  useEffect(() => {
    if (typeof window !== 'undefined') {
      let inIframe = false;
      try {
        inIframe = window.self !== window.top;
      } catch {
        inIframe = true; // Cross-origin access error confirms we are in an iframe
      }
      const searchParams = new URLSearchParams(window.location.search);
      const hasEmbedParam = searchParams.get('embed') === '1' || window.location.pathname.startsWith('/embed');
      setIsEmbedded(inIframe || hasEmbedParam);
    }
  }, []);
  // The tour's 3D intro model (if any) is shown once, before the 360° view
  const [introDone, setIntroDone] = useState(false);
  const [showDollhouseModal, setShowDollhouseModal] = useState(false);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [isAudioMuted, setIsAudioMuted] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [showShareModal, setShowShareModal] = useState(false);
  const [isOverlayModalOpen, setIsOverlayModalOpen] = useState(false);
  const [showPauseOverlay, setShowPauseOverlay] = useState(false);
  const [isSingleStep, setIsSingleStep] = useState(false);
  const [restartTrigger, setRestartTrigger] = useState(0);

  // Play Tour state
  const [playTours, setPlayTours] = useState<any[]>([]);
  const [isPlayingTour, setIsPlayingTour] = useState(false);
  const [hasPlayTourStarted, setHasPlayTourStarted] = useState(false);
  const [selectedPlayTourId, setSelectedPlayTourId] = useState<string | null>(null);
  const [currentPlayTourSceneIndex, setCurrentPlayTourSceneIndex] = useState(0);
  const [currentCamera, setCurrentCamera] = useState<{ yaw: number; pitch: number; fov: number } | null>(null);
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
  const containerRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pauseTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const autoplayTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const playTourProgressRef = useRef<number>(0);
  const playTourLastSceneIndexRef = useRef<number>(0);
  const playTourRestartTriggerRef = useRef<number>(0);
  const currentCameraRef = useRef<{ yaw: number; pitch: number; fov: number } | null>(null);
  currentCameraRef.current = currentCamera;
  const currentSceneIndexRef = useRef<number>(currentSceneIndex);
  currentSceneIndexRef.current = currentSceneIndex;

  const tourId = params.id as string;

  // Load default audio with extraction
  const loadDefaultAudio = async () => {
    // Direct audio file URL for tours without their own audio; no default music when unset
    const defaultAudioUrl = process.env.NEXT_PUBLIC_DEFAULT_AUDIO_URL;

    try {
      if (defaultAudioUrl) {
        const audio = new Audio(defaultAudioUrl);
        audio.loop = true;
        audio.volume = 0.3; // Lower volume for default audio
        audio.muted = true;
        audio.crossOrigin = 'anonymous';

        audio.addEventListener('canplay', () => {
          console.log('Default background audio loaded successfully');
        });

        audio.addEventListener('error', (e) => {
          console.log('Default audio playback error, using visual-only toggle');
        });

        audio.addEventListener('play', () => setIsAudioPlaying(true));
        audio.addEventListener('pause', () => setIsAudioPlaying(false));

        audioRef.current = audio;
        setIsAudioMuted(true);
        setIsAudioPlaying(false);
      } else {
        setIsAudioMuted(true);
        setIsAudioPlaying(false);
      }
    } catch (error) {
      console.error('Default audio extraction error:', error);
      setIsAudioMuted(true);
      setIsAudioPlaying(false);
    }
  };

  // Load tour-specific audio
  const loadTourAudio = (audioUrl: string, isCustomAttempt: boolean = false) => {
    console.log('[TourViewer Audio] Loading tour audio:', audioUrl);
    const audio = new Audio(audioUrl);
    audio.loop = true;
    audio.volume = 0.5; // Set default volume to 50%
    audio.muted = true; // Start muted
    audio.crossOrigin = 'anonymous';

    audio.addEventListener('canplay', () => {
      console.log('[TourViewer Audio] Audio ready to play:', audioUrl);
      setAudioError(null);
    });

    audio.addEventListener('error', (e) => {
      console.error('[TourViewer Audio] Failed to load audio:', audioUrl, e);
      setAudioError('Failed to load tour background audio');

      // Don't fall back to default audio - just keep the audio controls disabled
      // This matches the TourEditor behavior where custom audio is always respected
    });

    audio.addEventListener('play', () => setIsAudioPlaying(true));
    audio.addEventListener('pause', () => setIsAudioPlaying(false));

    audioRef.current = audio;
    setIsAudioMuted(true);
    setIsAudioPlaying(false);
  };

  // Extract audio from sharing services for tour-specific audio
  const extractTourAudio = async (audioUrl: string) => {
    try {
      console.log('[TourViewer Audio] Attempting to extract audio from:', audioUrl);
      const response = await fetch(`/api/extract-audio?url=${encodeURIComponent(audioUrl)}`);
      const result = await response.json();

      if (result.success && result.audioUrl) {
        console.log('[TourViewer Audio] Extraction successful, loading:', result.audioUrl);
        loadTourAudio(result.audioUrl, false);
      } else {
        console.warn('[TourViewer Audio] Extraction failed, falling back to original URL');
        loadTourAudio(audioUrl, false);
      }
    } catch (error) {
      console.error('[TourViewer Audio] Extraction error:', error);
      loadTourAudio(audioUrl, false);
    }
  };

  useEffect(() => {
    if (!tourId) {
      setError('Tour ID is required');
      setLoading(false);
      return;
    }

    fetchTourData();
  }, [tourId]);

  const fetchTourData = async () => {
    try {
      setLoading(true);
      setError(null);

      // Use the public API that includes both tour, scenes, and hotspots
      const response = await fetch(`/api/public/tours/${tourId}`, { cache: 'no-store' });

      if (!response.ok) {
        throw new Error('Failed to fetch tour data');
      }

      const data = await response.json();
      console.log('[PublicTourViewer] Fetched data:', data);
      setTour(data.tour);
      setScenes(data.scenes || []);

      // Replace URL with tour slug if available (only on direct browser visits, never inside an iframe or /embed)
      if (typeof window !== 'undefined' && data.tour?.slug) {
        let inIframe = false;
        try {
          inIframe = window.self !== window.top;
        } catch {
          inIframe = true;
        }
        const searchParams = new URLSearchParams(window.location.search);
        const hasEmbedParam = searchParams.get('embed') === '1' || window.location.pathname.startsWith('/embed');
        if (!inIframe && !hasEmbedParam) {
          const targetPath = `/tours/${data.tour.slug}`;
          if (window.location.pathname !== targetPath) {
            window.history.replaceState(null, '', `${targetPath}${window.location.search}${window.location.hash}`);
          }
        }
      }

      // Fetch hotspots and overlays for all scenes
      if (data.scenes && data.scenes.length > 0) {
        const allHotspots: Hotspot[] = [];
        const allOverlays: Overlay[] = [];

        data.scenes.forEach((scene: any) => {
          if (scene.hotspots && scene.hotspots.length > 0) {
            allHotspots.push(...scene.hotspots);
          }
          if (scene.overlays && scene.overlays.length > 0) {
            allOverlays.push(...scene.overlays);
          }
        });

        setAllHotspots(allHotspots);
        setAllOverlays(allOverlays);
      }

      const playToursData = data.playTours || [];

      // Sort play tour scenes by sequence order
      playToursData.forEach((pt: any) => {
        if (pt.play_tour_scenes) {
          pt.play_tour_scenes.sort((a: any, b: any) => (a.sequence_order || 0) - (b.sequence_order || 0));
        }
      });

      setPlayTours(playToursData);

      if (playToursData.length > 0) {
        setSelectedPlayTourId(playToursData[0].id);

        // Find the index of the first scene of the first play tour in the scenes array
        const firstPlayTour = playToursData[0];
        if (firstPlayTour.play_tour_scenes && firstPlayTour.play_tour_scenes.length > 0) {
          const firstSceneId = firstPlayTour.play_tour_scenes[0].scene_id;
          const sceneIndex = (data.scenes || []).findIndex((s: any) => s.id === firstSceneId);
          if (sceneIndex !== -1) {
            setCurrentSceneIndex(sceneIndex);
          }
        }
      }

      setLoading(false);
    } catch (error) {
      console.error('Error fetching tour data:', error);
      setError('Failed to load tour. This tour may require authentication or may not exist.');
      setLoading(false);
    }
  };

  const handleExit = useCallback(() => {
    if (isEmbedded) return;
    if (typeof window !== 'undefined') {
      if (window.history.length > 1 && document.referrer && document.referrer.includes(window.location.host)) {
        router.back();
      } else {
        router.push('/showcase');
      }
    }
  }, [router, isEmbedded]);

  const triggerPauseAnimation = useCallback(() => {
    if (pauseTimeoutRef.current) clearTimeout(pauseTimeoutRef.current);
    setShowPauseOverlay(true);
    pauseTimeoutRef.current = setTimeout(() => setShowPauseOverlay(false), 500);
  }, []);

  const handleSceneChange = useCallback((index: number) => {
    if (index === currentSceneIndex || isTransitioning) {
      if (index === currentSceneIndex) {
        setRestartTrigger(prev => prev + 1);
      }
      return;
    }

    // Mark this as a manual scene change (user clicked progress bar or navigation buttons)
    setIsManualSceneChange(true);

    // Interrupt any active playback when changing scenes manually
    setIsPlayingTour(false);
    setIsAutoplay(false);
    setCurrentCamera(null); // Reset forced camera control

    setIsTransitioning(true);

    // Sync Play Tour progress bar if expected scene is in the current tour
    if (selectedPlayTourId) {
      const selectedTour = playTours.find(t => t.id === selectedPlayTourId);
      if (selectedTour && selectedTour.play_tour_scenes) {
        const nextSceneId = scenes[index]?.id;
        const matchingIndex = selectedTour.play_tour_scenes.findIndex((ps: any) => ps.scene_id === nextSceneId);
        if (matchingIndex !== -1) {
          setCurrentPlayTourSceneIndex(matchingIndex);
        }
      }
    }

    // Faster transition - immediate scene change with quick overlay
    setTimeout(() => {
      setCurrentSceneIndex(index);
    }, 100);

    // Reset transition state after animation completes
    setTimeout(() => {
      setIsTransitioning(false);
    }, 600);
  }, [currentSceneIndex, isTransitioning, scenes, selectedPlayTourId, playTours]);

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
    if (sceneIndex !== -1 && sceneIndex !== currentSceneIndexRef.current) {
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
        playTourProgressRef.current = progress;

        const direction = pScene.transition_direction || 'forward';
        const { yawOffset, pitchOffset, fovOffset } = pathPlayer.hasPoints
          ? { yawOffset: 0, pitchOffset: 0, fovOffset: 0 }
          : calculateTransitionOffsets(direction, progress);

        const pathPoint = pathPlayer.at(progress * moveDuration);
        const currentYaw = pathPoint.yaw + yawOffset;
        const currentPitch = Math.max(-85, Math.min(85, pathPoint.pitch + pitchOffset));
        const currentFov = Math.max(20, Math.min(120, pathPoint.fov + fovOffset));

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

  // Modified Autoplay Toggle to prioritize Play Tour
  const toggleAutoplay = useCallback(() => {
    if (playTours.length > 0) {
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
      const nextState = !isAutoplay;
      if (!nextState) triggerPauseAnimation();
      setIsAutoplay(nextState);
    }
  }, [isPlayingTour, isAutoplay, playTours, triggerPauseAnimation, currentSceneIndex, scenes, selectedPlayTourId, currentPlayTourSceneIndex]);

  const playTourDisplayScenes = useMemo(() => {
    if (!selectedPlayTourId) return null;
    const selectedTour = playTours.find(t => t.id === selectedPlayTourId);
    if (!selectedTour || !selectedTour.play_tour_scenes) return null;

    return selectedTour.play_tour_scenes.map((ps: any, idx: number) => {
      const baseScene = scenes.find(s => s.id === ps.scene_id);
      return {
        ...baseScene,
        id: `${ps.id}-${idx}`, // Unique ID for progress segments
        move_duration: createCameraPathPlayer(ps).duration, // full step length incl. start pause and point times
        wait_duration: ps.wait_duration,
        title: ps.title,
        description: ps.description
      };
    });
  }, [isPlayingTour, selectedPlayTourId, playTours, scenes]);

  const currentPlayTourScene = useMemo(() => {
    if (!selectedPlayTourId) return null;
    const selectedTour = playTours.find(t => t.id === selectedPlayTourId);
    return selectedTour?.play_tour_scenes?.[currentPlayTourSceneIndex] || null;
  }, [isPlayingTour, selectedPlayTourId, playTours, currentPlayTourSceneIndex]);

  // Auto-advance scenes when standard autoplay is enabled
  useEffect(() => {
    if (!isAutoplay || isPlayingTour || scenes.length <= 1 || isTransitioning || isOverlayModalOpen) {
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
      handleSceneChange(nextIndex);
    }, autoplayInterval);

    // Cleanup function
    return () => {
      if (autoplayTimeoutRef.current) {
        clearTimeout(autoplayTimeoutRef.current);
        autoplayTimeoutRef.current = null;
      }
    };
  }, [isAutoplay, currentSceneIndex, scenes.length, isTransitioning, isOverlayModalOpen, handleSceneChange]);

  const handlePrevScene = useCallback(() => {
    if (isTransitioning) return;

    if (selectedPlayTourId && playTourDisplayScenes) {
      // Navigate through Play Tour sequence - direct navigation without scene sync
      if (currentPlayTourSceneIndex > 0) {
        const newIndex = currentPlayTourSceneIndex - 1;
        setCurrentPlayTourSceneIndex(newIndex);
        setIsManualSceneChange(false);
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
      handleSceneChange(newIndex);
    }
  }, [currentSceneIndex, scenes.length, isTransitioning, handleSceneChange, selectedPlayTourId, playTourDisplayScenes, currentPlayTourSceneIndex, isPlayingTour]);

  const handleNextScene = useCallback(() => {
    if (isTransitioning) return;

    if (selectedPlayTourId && playTourDisplayScenes) {
      // Navigate through Play Tour sequence - direct navigation without scene sync
      if (currentPlayTourSceneIndex < playTourDisplayScenes.length - 1) {
        const newIndex = currentPlayTourSceneIndex + 1;
        setCurrentPlayTourSceneIndex(newIndex);
        setIsManualSceneChange(false);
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
      handleSceneChange(newIndex);
    }
  }, [currentSceneIndex, scenes.length, isTransitioning, handleSceneChange, selectedPlayTourId, playTourDisplayScenes, currentPlayTourSceneIndex, playTours, isPlayingTour]);

  const handleViewerSceneChange = useCallback((sceneId: string) => {
    const sceneIndex = scenes.findIndex(s => s.id === sceneId);
    if (sceneIndex !== -1 && sceneIndex !== currentSceneIndex) {
      // This is hotspot navigation, not manual scene change
      setIsManualSceneChange(false);
      setCurrentSceneIndex(sceneIndex);

      // If user navigates via hotspot while Play Tour is paused, ensure progress restarts cleanly
      playTourProgressRef.current = 0;
      setRestartTrigger(prev => prev + 1);

      // Keep Play Tour progress bar index in sync if this scene exists in the selected play tour
      if (selectedPlayTourId) {
        const selectedTour = playTours.find(t => t.id === selectedPlayTourId);
        const matchingIndex = selectedTour?.play_tour_scenes?.findIndex((ps: any) => ps.scene_id === sceneId) ?? -1;
        if (matchingIndex !== -1) {
          setCurrentPlayTourSceneIndex(matchingIndex);
        }
      }
    }
  }, [scenes, currentSceneIndex, selectedPlayTourId, playTours]);

  const handleHotspotClick = useCallback((hotspot: Hotspot) => {
    if (hotspot.kind === 'navigation') {
      // Handle navigation hotspots - check both target_scene_id and payload.targetSceneId
      let targetSceneId = hotspot.target_scene_id;

      // If no direct target_scene_id, check payload
      if (!targetSceneId && hotspot.payload) {
        try {
          const payload = JSON.parse(hotspot.payload);
          targetSceneId = payload.targetSceneId;
        } catch (error) {
          console.error('Error parsing navigation hotspot payload:', error);
        }
      }

      if (targetSceneId) {
        const targetSceneIndex = scenes.findIndex(scene => scene.id === targetSceneId);
        if (targetSceneIndex !== -1) {
          // Reset Play Tour progress when navigating via hotspots
          playTourProgressRef.current = 0;
          setRestartTrigger(prev => prev + 1);
          handleViewerSceneChange(targetSceneId);
        }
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

        // Pause autoplay when modal opens
        const wasAutoplayActive = isAutoplay;
        const wasPlayingTourActive = isPlayingTour;

        if (isAutoplay) setIsAutoplay(false);
        if (isPlayingTour) setIsPlayingTour(false);
        setIsOverlayModalOpen(true);

        // Create and show info modal
        const modal = document.createElement('div');
        modal.className = 'absolute inset-0 bg-black/50 backdrop-blur-sm z-[100] flex items-center justify-center p-4';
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
          setIsOverlayModalOpen(false);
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
  }, [scenes, handleSceneChange, isAutoplay, setIsAutoplay, isPlayingTour, setIsPlayingTour, setIsOverlayModalOpen]);

  const handleCenterPlayClick = useCallback(() => {
    setShowControls(true);
    if (playTours.length > 0) {
      setCurrentPlayTourSceneIndex(0);
      setIsPlayingTour(true);
      setHasPlayTourStarted(true);

      // Force navigation to the first scene of the play tour
      const selectedTour = playTours.find(t => t.id === selectedPlayTourId);
      if (selectedTour && selectedTour.play_tour_scenes?.length > 0) {
        const firstSceneId = selectedTour.play_tour_scenes[0].scene_id;
        const sceneIndex = scenes.findIndex((s: Scene) => s.id === firstSceneId);
        if (sceneIndex !== -1 && sceneIndex !== currentSceneIndex) {
          handleSceneChange(sceneIndex);
        }
      }
    } else {
      setIsAutoplay(true);
    }
  }, [playTours, selectedPlayTourId, currentSceneIndex, scenes, handleSceneChange]);

  // Effect to log scene changes and hotspot data
  useEffect(() => {
    if (scenes.length > 0 && allHotspots.length > 0) {
      const currentScene = scenes[currentSceneIndex];
      const currentSceneHotspots = allHotspots.filter(h => h.scene_id === currentScene?.id);
    }
  }, [currentSceneIndex, scenes, allHotspots]);

  const toggleFullscreen = useCallback(async () => {
    if (!containerRef.current) return;

    try {
      if (!isFullscreen) {
        if (containerRef.current.requestFullscreen) {
          await containerRef.current.requestFullscreen();
        } else {
          const element = containerRef.current as HTMLElement & {
            webkitRequestFullscreen?: () => Promise<void>;
            msRequestFullscreen?: () => Promise<void>;
          };
          if (element.webkitRequestFullscreen) {
            await element.webkitRequestFullscreen();
          } else if (element.msRequestFullscreen) {
            await element.msRequestFullscreen();
          }
        }
      } else {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else {
          const doc = document as Document & {
            webkitExitFullscreen?: () => Promise<void>;
            msExitFullscreen?: () => Promise<void>;
          };
          if (doc.webkitExitFullscreen) {
            await doc.webkitExitFullscreen();
          } else if (doc.msExitFullscreen) {
            await doc.msExitFullscreen();
          }
        }
      }
    } catch (error) {
      console.error('Fullscreen toggle failed:', error);
    }
  }, [isFullscreen]);

  // Listen for fullscreen changes
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (isTransitioning) return;

      switch (event.key) {
        case 'ArrowLeft':
          event.preventDefault();
          handlePrevScene();
          break;
        case 'ArrowRight':
          event.preventDefault();
          handleNextScene();
          break;
        case ' ':
          event.preventDefault();
          toggleAutoplay();
          break;
        case 'f':
        case 'F':
          if (event.ctrlKey || event.metaKey) return;
          event.preventDefault();
          toggleFullscreen();
          break;
        case 'Escape':
          if (isFullscreen) {
            event.preventDefault();
            toggleFullscreen();
          }
          break;
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('msfullscreenchange', handleFullscreenChange);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('msfullscreenchange', handleFullscreenChange);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isFullscreen, isTransitioning, handlePrevScene, handleNextScene, toggleAutoplay, toggleFullscreen]);

  // Initialize background audio
  useEffect(() => {
    // Don't initialize audio until tour is loaded
    if (!tour) {
      return;
    }

    // Clean up any existing audio first
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }

    if (tour?.background_audio_url && tour.background_audio_url.trim() !== '') {
      const audioUrl = tour.background_audio_url;

      // Check if it's a sharing service URL that needs extraction
      const isFileSharing = (audioUrl.includes('jumpshare.com') && audioUrl.includes('/share/')) ||
        (audioUrl.includes('audio.com') && audioUrl.includes('/audio/')) ||
        (audioUrl.includes('soundcloud.com') && audioUrl.includes('/tracks/')) ||
        (audioUrl.includes('dropbox.com') && audioUrl.includes('/s/')) ||
        (audioUrl.includes('drive.google.com') && audioUrl.includes('/file/d/'));

      if (isFileSharing) {
        // Extract audio URL for sharing services
        extractTourAudio(audioUrl);
      } else {
        // Direct audio URL
        loadTourAudio(audioUrl);
      }
    } else {
      // No tour-specific audio, load default audio
      loadDefaultAudio();
    }

    // Cleanup function
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, [tour?.id, tour?.background_audio_url]);



  // Audio control functions - Single toggle button (works even without audio)
  const toggleAudio = useCallback(() => {
    if (audioRef.current) {
      // If we have actual audio
      if (isAudioPlaying && !isAudioMuted) {
        // If playing and not muted, pause and mute
        audioRef.current.pause();
        audioRef.current.muted = true;
        setIsAudioMuted(true);
        setIsAudioPlaying(false);
      } else {
        // If paused or muted, play and unmute
        audioRef.current.muted = false;
        setIsAudioMuted(false);
        audioRef.current.play().then(() => {
          setIsAudioPlaying(true);
        }).catch(err => {
          console.error('Failed to play audio:', err);
          setAudioError('Failed to play audio. User interaction may be required.');
          setIsAudioPlaying(false);
          setIsAudioMuted(true);
        });
      }
    } else {
      // No actual audio, just toggle the visual state for demo
      if (isAudioPlaying) {
        setIsAudioPlaying(false);
        setIsAudioMuted(true);
      } else {
        setIsAudioPlaying(true);
        setIsAudioMuted(false);
      }
    }
  }, [isAudioPlaying, isAudioMuted]);

  // Share functionality
  const handleShare = useCallback(async () => {
    // Always show modal for consistent experience
    setShowShareModal(true);
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-amber-600 via-amber-700 to-amber-900">
        <div className="text-center">
          <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-white mx-auto mb-4"></div>
          <h2 className="text-2xl font-semibold text-white mb-2">Loading Virtual Tour...</h2>
          <p className="text-amber-100">Preparing your immersive experience</p>
        </div>
      </div>
    );
  }

  if (error || !tour || scenes.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-amber-600 via-amber-700 to-amber-900">
        <div className="text-center max-w-md mx-auto px-6">
          <div className="bg-white/10 backdrop-blur-lg rounded-lg p-8">
            <div className="text-6xl mb-4">🏠</div>
            <h2 className="text-2xl font-semibold text-white mb-4">Virtual Tour Not Available</h2>
            <p className="text-amber-100 mb-6">
              {error || 'This tour is not available for public viewing or requires authentication.'}
            </p>
            <button
              onClick={() => window.close()}
              className="bg-white/20 hover:bg-white/30 text-white px-6 py-2 rounded-lg transition-colors duration-200 cursor-pointer"
            >
              Close Window
            </button>
          </div>
        </div>
      </div>
    );
  }

  const currentScene = scenes[currentSceneIndex];
  const currentSceneHotspots = allHotspots.filter(hotspot => hotspot.scene_id === currentScene?.id);
  const currentSceneOverlays = allOverlays.filter(overlay => overlay.scene_id === currentScene?.id);

  return (
    <div
      ref={containerRef}
      className={`min-h-screen bg-black overflow-hidden select-none ${isFullscreen ? 'fixed inset-0 z-50' : ''}`}
    >
      {/* Tour Viewer */}
      <div className={`${isFullscreen ? 'h-screen' : 'h-screen'} relative touch-none select-none`}>
        {tour.intro_model_url && (!introDone || showDollhouseModal) && (
          <IntroModelScreen
            modelUrl={tour.intro_model_url}
            title={tour.name}
            rooms={(tour.intro_model_rooms || []).flatMap((room, idx) => {
              const scene = scenes.find(s => s.id === room.sceneId);
              return scene
                ? [
                    {
                      ...room,
                      number: room.number ?? (idx + 1),
                      label: room.label || scene.name || 'Room',
                      description: room.description,
                    },
                  ]
                : [];
            })}
            onClose={introDone ? () => setShowDollhouseModal(false) : undefined}
            onEnter={() => {
              setIntroDone(true);
              setShowDollhouseModal(false);
              handleCenterPlayClick();
            }}
            onEnterRoom={(sceneId) => {
              // Open the tour at the clicked room (no autoplay, so visitors can look around)
              setIntroDone(true);
              setShowDollhouseModal(false);
              setShowControls(true);
              const index = scenes.findIndex(s => s.id === sceneId);
              if (index !== -1) handleSceneChange(index);
            }}
          />
        )}
        <CubeMapViewer
          tour={tour}
          currentScene={currentScene}
          scenes={scenes}
          onSceneChange={handleViewerSceneChange}
          onHotspotClick={handleHotspotClick}
          hotspots={showControls && !isAutoplay && !isPlayingTour ? currentSceneHotspots : []} // hidden while playing, shown on pause
          overlays={showControls ? currentSceneOverlays : []}
          autoRotate={isAutoplay}
          forcedCameraPosition={currentCamera}
          isPlaybackMode={isPlayingTour}
          preloadSceneIds={preloadSceneIds}
          isManualSceneChange={isManualSceneChange}
          onOverlayPause={() => {
            if (isPlayingTour) {
              setIsPlayingTour(false);
              // Keep current camera position when pausing
            } else {
              setIsAutoplay(false);
            }
            triggerPauseAnimation();
          }}
        />

        {/* Transient Pause Icon Overlay */}
        <div
          className={`absolute inset-0 flex items-center justify-center pointer-events-none z-40 transition-opacity duration-300 ${showPauseOverlay ? 'opacity-100' : 'opacity-0'}`}
        >
          <div className="bg-black/30 backdrop-blur-sm rounded-full p-8 flex items-center justify-center border border-white/20">
            <div className="flex gap-2">
              <div className="w-4 h-12 bg-white rounded-sm shadow-xl"></div>
              <div className="w-4 h-12 bg-white rounded-sm shadow-xl"></div>
            </div>
          </div>
        </div>

        {/* Play Tour Title/Description Overlay */}
        <PlayTourOverlay
          title={playTourDisplayScenes ? playTourDisplayScenes[currentPlayTourSceneIndex]?.title : undefined}
          description={playTourDisplayScenes ? playTourDisplayScenes[currentPlayTourSceneIndex]?.description : undefined}
          isVisible={!!(hasPlayTourStarted && playTourDisplayScenes && playTourDisplayScenes[currentPlayTourSceneIndex])}
        />

        {/* Top Left Header: Exit Button & Tour Info */}
        <div className="absolute top-4 left-4 z-30 max-w-md flex flex-col items-start gap-2">
          {/* Exit Button - hidden when embedded inside an iframe */}
          {!isEmbedded && (
            <button
              onClick={handleExit}
              className="group flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/60 hover:bg-black/85 backdrop-blur-md text-white text-xs font-semibold border border-white/20 shadow-lg transition-all duration-200 cursor-pointer hover:border-white/40"
              title="Exit Tour"
            >
              <ChevronLeft className="w-4 h-4 text-white group-hover:-translate-x-0.5 transition-transform" />
              <span>Exit</span>
            </button>
          )}

          {/* Tour Title & Info Card */}
          <div className="bg-black/40 backdrop-blur-md px-3.5 py-2 rounded-xl border border-white/15 shadow-xl max-w-xs sm:max-w-sm">
            <h3 className="text-white text-base sm:text-lg font-bold leading-snug drop-shadow">
              {tour.name || 'Virtual Tour'}
            </h3>
            {tour.location && (
              <p className="text-amber-300 text-xs font-medium flex items-center gap-1 mt-0.5 drop-shadow">
                <Icon icon="material-symbols:location-on" className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                <span className="truncate">{tour.location}</span>
              </p>
            )}
            {tour.description && (
              <p className="text-white/80 text-[11px] mt-1 line-clamp-2 leading-relaxed">
                {tour.description}
              </p>
            )}
          </div>
        </div>

        {/* Top Right Controls - Only show when controls are active */}
        {showControls && (
          <div className="absolute top-4 right-4 z-30 flex gap-2">
            {/* 3D Dollhouse & Floor Plan button */}
            {tour.intro_model_url && (
              <button
                onClick={() => setShowDollhouseModal(true)}
                className="bg-black/50 backdrop-blur-sm text-white p-2 rounded-full hover:bg-black/70 transition-colors cursor-pointer group relative"
                title="View 3D Dollhouse & Floor Plan"
              >
                <Box className="w-5 h-5 text-amber-400 group-hover:scale-110 transition-transform" />
              </button>
            )}

            {/* Share Button */}
            <button
              onClick={handleShare}
              className="bg-black/50 backdrop-blur-sm text-white p-2 rounded-full hover:bg-black/70 transition-colors cursor-pointer"
              title="Share Tour"
            >
              <Share2 className="w-5 h-5" />
            </button>

            {/* Audio Control - Single toggle button */}
            <button
              onClick={toggleAudio}
              className={`backdrop-blur-sm text-white p-2 rounded-full transition-colors cursor-pointer ${isAudioPlaying
                ? 'bg-green-600 hover:bg-green-700'
                : 'bg-black/50 hover:bg-black/70'
                }`}
              title={isAudioPlaying ? 'Mute Audio' : 'Play Audio'}
            >
              {isAudioPlaying ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
            </button>

            {/* Fullscreen Button */}
            <button
              onClick={toggleFullscreen}
              className="bg-black/50 backdrop-blur-sm text-white p-2 rounded-full hover:bg-black/70 transition-colors cursor-pointer"
              title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            >
              {isFullscreen ? <Minimize className="w-5 h-5" /> : <Maximize className="w-5 h-5" />}
            </button>
          </div>
        )}

        {/* Controls - Always active */}
        {showControls && (
          <>
            <div className="absolute bottom-6 left-6 z-30">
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
                      {/* Previous Tooltip */}
                      <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 opacity-0 group-hover:opacity-100 transition-all duration-200 pointer-events-none">
                        <div className="bg-black/80 backdrop-blur-sm text-white text-sm px-3 py-2 rounded-lg whitespace-nowrap">
                          Previous
                        </div>
                        {/* Arrow pointing down */}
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
                      {/* Play/Pause Tooltip */}
                      <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 opacity-0 group-hover:opacity-100 transition-all duration-200 pointer-events-none">
                        <div className="bg-black/80 backdrop-blur-sm text-white text-sm px-3 py-2 rounded-lg whitespace-nowrap">
                          {isPlayingTour ? 'Stop Play Tour' : isAutoplay ? 'Pause' : 'Play'}
                        </div>
                        {/* Arrow pointing down */}
                        <div className="absolute top-full left-1/2 transform -translate-x-1/2 w-0 h-0 border-l-2 border-r-2 border-t-4 border-transparent border-t-black/80"></div>
                      </div>
                    </button>
                    <button
                      onClick={handleNextScene}
                      disabled={isTransitioning}
                      className="relative p-2.5 hover:bg-gray-100 rounded-full transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer group"
                    >
                      <ChevronRight className="w-4 h-4 text-gray-700 group-hover:text-gray-900 transition-colors" />
                      {/* Next Tooltip */}
                      <div className="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 opacity-0 group-hover:opacity-100 transition-all duration-200 pointer-events-none">
                        <div className="bg-black/80 backdrop-blur-sm text-white text-sm px-3 py-2 rounded-lg whitespace-nowrap">
                          Next
                        </div>
                        {/* Arrow pointing down */}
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

            {(isAutoplay || isPlayingTour) && (
              <ProgressBar
                scenes={selectedPlayTourId && playTourDisplayScenes ? playTourDisplayScenes : scenes}
                currentSceneIndex={selectedPlayTourId ? currentPlayTourSceneIndex : currentSceneIndex}
                isAutoplay={isAutoplay || isPlayingTour}
                isTransitioning={isTransitioning}
                onSceneChange={selectedPlayTourId ? (idx) => {
                  if (idx === currentPlayTourSceneIndex) {
                    setRestartTrigger(prev => prev + 1);
                    return;
                  }
                  setCurrentPlayTourSceneIndex(idx);
                  playTourProgressRef.current = 0;
                  if (!isPlayingTour) {
                    const selectedTour = playTours.find(t => t.id === selectedPlayTourId);
                    const pScene = selectedTour?.play_tour_scenes?.[idx];
                    if (pScene) {
                      const sceneIdx = scenes.findIndex(s => s.id === pScene.scene_id);
                      if (sceneIdx !== -1) {
                        // Use handleSceneChange to properly set manual scene change flag
                        handleSceneChange(sceneIdx);
                      }
                    }
                  }
                } : handleSceneChange}
                isOverlayModalOpen={isOverlayModalOpen}
                segmentDuration={selectedPlayTourId && currentPlayTourScene
                  ? (createCameraPathPlayer(currentPlayTourScene).duration + Math.max(0, currentPlayTourScene.wait_duration ?? 0))
                  : (tour?.auto_change_interval || 12000)}
                forcedProgress={playTourProgressRef.current}
                restartTrigger={restartTrigger}
              />
            )}
          </>
        )}

        {/* Room strip - jump to any room, like Matterport's highlight reel */}
        {showControls && scenes.length > 1 && (
          <div className="absolute bottom-24 left-1/2 -translate-x-1/2 z-30 w-full max-w-[min(720px,calc(100%-2rem))] flex flex-col items-center gap-2">
            <button
              onClick={() => setShowRoomStrip(v => !v)}
              className="px-3 py-1 rounded-full bg-black/50 backdrop-blur-sm text-white text-xs font-medium hover:bg-black/70 cursor-pointer"
            >
              {showRoomStrip ? 'Hide rooms' : `Rooms (${scenes.length})`}
            </button>
            {showRoomStrip && (
              <div className="w-full flex gap-2 overflow-x-auto p-2 rounded-xl bg-black/40 backdrop-blur-sm">
                {scenes.map((scene, index) => {
                  const thumb = getSceneThumbnail(scene);
                  const isCurrent = index === currentSceneIndex;
                  return (
                    <button
                      key={scene.id}
                      onClick={() => !isCurrent && handleSceneChange(index)}
                      disabled={isTransitioning}
                      title={scene.name || `Room ${index + 1}`}
                      className={`relative flex-shrink-0 w-28 rounded-lg overflow-hidden border-2 transition-all cursor-pointer disabled:cursor-wait ${isCurrent ? 'border-white' : 'border-transparent opacity-75 hover:opacity-100'}`}
                    >
                      <div className="h-16 bg-gray-700">
                        {thumb && <img src={thumb} alt={scene.name} className="w-full h-full object-cover" />}
                      </div>
                      <span className="absolute inset-x-0 bottom-0 px-1.5 py-0.5 bg-gradient-to-t from-black/80 to-transparent text-white text-[11px] font-medium truncate text-left">
                        {scene.name || `Room ${index + 1}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TheNimto Logo - Only visible after controls are activated */}
        {showControls && (
          <div className="absolute bottom-1 right-4 z-30">
            <img
              src="/TheNimto.png"
              alt="TheNimto"
              className="h-30 w-auto opacity-100 transition-opacity duration-200"
            />
          </div>
        )}
      </div>

      {/* Share Modal */}
      <ShareModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        tourName={tour?.name || 'Virtual Tour'}
        tourUrl={typeof window !== 'undefined' ? (tour?.slug ? `${window.location.origin}/tours/${tour.slug}` : window.location.href) : ''}
      />
    </div>
  );
}