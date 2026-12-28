import fs from 'node:fs';

const file = process.argv[2] ?? 'source/webar_project/src/components/ARExperience.tsx';
let source = fs.readFileSync(file, 'utf8');

function replaceExactly(from, to, label) {
  const count = source.split(from).length - 1;
  if (count !== 1) throw new Error(`${label}: expected exactly one match, got ${count}`);
  source = source.replace(from, to);
}

replaceExactly(
  "import { X, RotateCcw, CameraOff, AlertTriangle, Loader2, Volume2, VolumeX } from 'lucide-react';",
  "import { X, RotateCcw, Camera, CameraOff, AlertTriangle, Loader2, Volume2, VolumeX } from 'lucide-react';",
  'camera icon import',
);
replaceExactly(
  "    setPixelRatio: (n: number) => void;",
  "    setPixelRatio: (n: number) => void;\n    setClearColor: (color: number, alpha?: number) => void;",
  'transparent AR canvas support',
);
replaceExactly(
  "        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));",
  "        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));\n        // The AR canvas must be transparent so the live camera video remains visible beneath it.\n        renderer.setClearColor(0x000000, 0);",
  'make AR canvas transparent',
);

replaceExactly(
  "type UiStatus =\n  | 'boot'\n  | 'no-target'",
  "type UiStatus =\n  | 'boot'\n  | 'ready'\n  | 'no-target'",
  'ready UI status',
);
replaceExactly(
  "  const audioEnabledRef = useRef(true);\n  const [status, setStatus] = useState<UiStatus>('boot');",
  "  const audioEnabledRef = useRef(true);\n  const targetFoundRef = useRef(false);\n  const [status, setStatus] = useState<UiStatus>('boot');",
  'target found ref',
);

const insertAfter = `  const handleExit = useCallback(async () => {
    await cleanup();
    onExit();
  }, [cleanup, onExit]);
`;
const startCallback = `
  // Start the camera only from an explicit user click. Some mobile browsers
  // reject or stall camera startup when getUserMedia is called after async imports.
  const startCamera = useCallback(async () => {
    const mind = mindarRef.current;
    if (!mind) {
      setErrorMsg('AR ещё не готово. Вернитесь на главный экран и попробуйте снова.');
      setStatus('error');
      return;
    }

    if (!window.isSecureContext) {
      setErrorMsg('Камера работает только на защищённой странице HTTPS. Откройте опубликованную ссылку GitHub Pages.');
      setStatus('error');
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Этот браузер не предоставляет доступ к камере. Откройте ссылку напрямую в Chrome или Safari, а не во встроенном браузере мессенджера.');
      setStatus('error');
      return;
    }

    targetFoundRef.current = false;
    runningRef.current = true;
    setStatus('requesting-camera');

    // Разблокируем звук AR-видео прямо внутри клика по кнопке: так браузер
    // (включая iOS Safari) разрешит воспроизведение со звуком, когда открытка
    // будет распознана.
    const sceneVideo = videoRef.current;
    if (sceneVideo && audioEnabledRef.current) {
      try {
        sceneVideo.muted = false;
        sceneVideo.volume = 1;
        const unlocking = sceneVideo.play();
        sceneVideo.pause();
        sceneVideo.currentTime = 0;
        void Promise.resolve(unlocking).catch(() => {});
      } catch { /* ignore */ }
    }

    try {
      await mind.start();

      // Explicitly restore the live camera element above the page background,
      // and keep the Three.js canvas transparent above the camera.
      const cameraVideo = mind.video ?? containerRef.current?.querySelector('video') ?? null;
      if (!cameraVideo) {
        throw new Error('MindAR запустился, но видеопоток камеры не найден в AR-контейнере.');
      }
      cameraVideo.muted = true;
      cameraVideo.playsInline = true;
      cameraVideo.setAttribute('playsinline', '');
      Object.assign(cameraVideo.style, {
        position: 'absolute',
        left: '0',
        top: '0',
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        zIndex: '1',
        display: 'block',
        opacity: '1',
        visibility: 'visible',
      });
      const arCanvas = containerRef.current?.querySelector('canvas');
      if (arCanvas) {
        Object.assign(arCanvas.style, {
          position: 'absolute',
          left: '0',
          top: '0',
          width: '100%',
          height: '100%',
          zIndex: '2',
          background: 'transparent',
        });
      }
      mind.renderer.setClearColor(0x000000, 0);
      await cameraVideo.play();

      setStatus(targetFoundRef.current ? 'tracking' : 'scanning');

      const tick = () => {
        if (!runningRef.current) return;
        const active = mindarRef.current;
        if (active) active.renderer.render(active.scene, active.camera);
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch (err) {
      runningRef.current = false;
      const cameraError = (err && typeof err === 'object' ? err : {}) as { name?: string; message?: string };
      const name = cameraError.name ?? 'UnknownError';
      const detail = cameraError.message ? '\\nПодробности: ' + cameraError.message : '';

      if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
        setErrorMsg('Браузер не разрешил доступ к камере. Проверьте разрешение камеры для сайта в настройках браузера и попробуйте снова.' + detail);
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setErrorMsg('Камера не найдена. Проверьте, что на устройстве есть рабочая камера.' + detail);
      } else if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
        setErrorMsg('Разрешение выдано, но камера занята или не может запуститься. Закройте приложение камеры и другие приложения, использующие камеру, затем попробуйте снова.' + detail);
      } else if (name === 'OverconstrainedError' || name === 'ConstraintNot satisfied') {
        setErrorMsg('Не удалось подобрать параметры камеры. Попробуйте другую камеру или браузер.' + detail);
      } else {
        setErrorMsg('Не удалось запустить камеру (' + name + '). Откройте сайт напрямую в Chrome или Safari и попробуйте ещё раз.' + detail);
      }

      try { mind.stop(); } catch { /* ignore */ }
      const cameraVideo = mind.video ?? containerRef.current?.querySelector('video') ?? undefined;
      const stream = cameraVideo?.srcObject as MediaStream | null | undefined;
      stream?.getTracks().forEach((track) => track.stop());
      setStatus('error');
    }
  }, []);
`;
replaceExactly(insertAfter, insertAfter + startCallback, 'insert explicit camera start callback');

replaceExactly(
  "      setStatus('requesting-camera');\n\n      try {",
  "      // Prepare MindAR and the video scene first; camera access is requested\n      // later from the explicit Start Camera button, inside a user gesture.\n      try {",
  'defer camera request until click',
);

const oldStartBlock = `        await mindarThree.start();
        if (cancelled) {
          mindarThree.stop();
          return;
        }

        runningRef.current = true;
        setStatus('scanning');

        const tick = () => {
          if (!runningRef.current) return;
          renderer.render(scene, camera);
          rafRef.current = requestAnimationFrame(tick);
        };
        tick();`;
const newStartBlock = `        if (cancelled) {
          mindarThree.stop();
          return;
        }

        setStatus('ready');`;
replaceExactly(oldStartBlock, newStartBlock, 'defer MindAR start');

replaceExactly(
  "        anchor.onTargetFound = () => {\n          if (!runningRef.current) return;\n          videoScene.show();",
  "        anchor.onTargetFound = () => {\n          if (!runningRef.current) return;\n          targetFoundRef.current = true;\n          videoScene.show();",
  'track target found',
);
replaceExactly(
  "        anchor.onTargetLost = () => {\n          if (!runningRef.current) return;\n          videoScene.pause();",
  "        anchor.onTargetLost = () => {\n          if (!runningRef.current) return;\n          targetFoundRef.current = false;\n          videoScene.pause();",
  'track target lost',
);

const bootOverlay = "        {(status === 'boot' || status === 'requesting-camera') && (";
const readyOverlay = `        {status === 'ready' && (
          <Overlay key="ready">
            <Camera className="mb-3 h-8 w-8 text-[#d4a5b0]" />
            <p className="font-display text-2xl text-[#5c4a4e]">Камера готова</p>
            <p className="mt-2 max-w-xs font-body text-sm leading-relaxed text-[#5c4a4e]/70">Нажми кнопку ниже, чтобы включить камеру и начать распознавание открытки.</p>
            <button
              type="button"
              onClick={() => void startCamera()}
              className="btn-magic mt-6 flex items-center justify-center gap-2 rounded-full px-7 py-3 font-body text-sm font-semibold text-[#5c4a4e]"
            >
              <Camera className="h-4 w-4" />
              Запустить камеру
            </button>
          </Overlay>
        )}`;
replaceExactly(bootOverlay, readyOverlay + "\n\n" + bootOverlay, 'add ready overlay');

fs.writeFileSync(file, source);
console.log(`Patched ${file}: camera startup now runs from an explicit user click.`);
