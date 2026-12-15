import { Link, useLocation } from 'react-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Footprints, ArrowUp, ArrowDown, LocateFixed, House, ChevronRight, Camera, Compass, Settings2, X, ArrowLeft, Star, Gift, SkipForward } from 'lucide-react';
import { views, type Action, type Place } from './interactions';
import ThreeWebGPUViewport, {
  type ViewportContext,
} from '@/engine/three/ThreeWebGPUViewport';
import { useSceneRuntime } from '@/engine/core/scene-context';
import { SoundscapeController } from '@/engine/core/soundscape';
import { createSnowyChristmasScene, type SnowyEveHandle } from './scene';

export default function SnowyChristmasEveScene() {
  const runtime = useSceneRuntime();
  const { state: navigation } = useLocation();
  const returning = useRef(Boolean(navigation?.fromParlour));
  const soundRef = useRef<SoundscapeController | null>(null);
  const handleRef = useRef<SnowyEveHandle | null>(null);
  const [hint, setHint] = useState(true);
  const [stop, setStop] = useState<number | null>(0);
  const [panel, setPanel] = useState<Place | 'gift' | null>(null);
  const [menu, setMenu] = useState<'views' | 'settings' | null>(null);
  const [notice, setNotice] = useState('');
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [economy, setEconomy] = useState(() => new URLSearchParams(location.search).has('lite'));
  const state = useRef({ runtime, reduced, economy });
  state.current = { runtime, reduced, economy };

  const setup = useCallback(async (ctx: ViewportContext) => {
    const handle = await createSnowyChristmasScene(ctx, {
      onCinematicEnd: () => state.current.runtime.setCinematicEnded(true),
      onStop: setStop,
      onPanel: key => { setPanel(key); setMenu(null); },
      paused: () => state.current.runtime.paused,
      economy: () => state.current.economy,
      reduced: () => state.current.reduced,
      chime: () => soundRef.current?.chime(),
      ambience: (...args) => soundRef.current?.ambience(...args),
    });
    if (ctx.bag.isDisposed) return handle;
    handleRef.current = handle;
    ctx.bag.onDispose(() => { if (handleRef.current === handle) handleRef.current = null; });
    if (returning.current) handle.act('skip');
    return handle;
  }, []);

  useEffect(() => {
    const sound = new SoundscapeController();
    soundRef.current = sound;
    return () => {
      soundRef.current = null;
      void sound.dispose();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void soundRef.current?.setMuted(runtime.muted || runtime.paused).catch(() => {
      if (!cancelled) {
        state.current.runtime.setMuted(true);
        setNotice('未能开启声音，请重试');
      }
    });
    return () => { cancelled = true; };
  }, [runtime.muted, runtime.paused]);

  useEffect(() => {
    if (runtime.replayToken) handleRef.current?.replay();
  }, [runtime.replayToken]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 2800);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      if (menu) setMenu(null);
      else handleRef.current?.act('back');
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [menu]);

  const indoor = panel === 'hall' || panel === 'bakery';
  const showStick = runtime.ready && runtime.hudVisible && !runtime.paused && !indoor && !menu;
  useEffect(() => {
    if (!showStick) handleRef.current?.stopMoving();
  }, [showStick]);
  useEffect(() => {
    if (!runtime.cinematicEnded || !hint) return;
    const timeout = window.setTimeout(() => setHint(false), 8500);
    return () => window.clearTimeout(timeout);
  }, [runtime.cinematicEnded, hint]);

  function act(action: Action) {
    setHint(false);
    setMenu(null);
    handleRef.current?.act(action);
  }
  function steer(e: React.PointerEvent<HTMLDivElement>) {
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left - rect.width / 2;
    const y = e.clientY - rect.top - rect.height / 2;
    const radius = Math.max(30, Math.hypot(x, y));
    el.style.setProperty('--stick-x', (30 * x / radius) + 'px');
    el.style.setProperty('--stick-y', (30 * y / radius) + 'px');
    handleRef.current?.steer(x / radius, -y / radius);
  }
  function capture() {
    handleRef.current?.capture(blob => {
      if (!blob) return setNotice('截图失败，请重试');
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'Christmas-Wonderland.png';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
      setNotice('已生成无界面截图');
    });
  }

  return <>
    <ThreeWebGPUViewport
      setup={setup}
      paused={runtime.paused}
      onBackend={runtime.setBackend}
      onReady={runtime.setReady}
      onError={runtime.reportError}
    />
    {showStick && !panel && runtime.cinematicEnded && (
      <div className="roam-controls">
        <div className="roam-stick hud-panel" role="group" aria-label="移动摇杆"
          onPointerDown={e => {
            e.currentTarget.setPointerCapture(e.pointerId);
            steer(e);
          }}
          onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) steer(e); }}
          onLostPointerCapture={e => {
            e.currentTarget.style.removeProperty('--stick-x');
            e.currentTarget.style.removeProperty('--stick-y');
            handleRef.current?.steer(0, 0);
          }}>
          <span />
        </div>
        <div className="roam-lift hud-panel">
          {[1, -1].map(sign => <button key={sign} className="hud-button" aria-label={sign > 0 ? '升高' : '降低'}
            onPointerDown={e => {
              e.currentTarget.setPointerCapture(e.pointerId);
              handleRef.current?.steer(0, 0, sign);
            }}
            onLostPointerCapture={() => handleRef.current?.steer(0, 0, 0)}>
            {sign > 0 ? <ArrowUp /> : <ArrowDown />}
          </button>)}
        </div>
      </div>
    )}
    {runtime.ready && runtime.hudVisible && (
      <div className="winter-tools">
        {hint && runtime.cinematicEnded && !menu && !panel && !notice &&
          <div className="roam-hint hud-panel">WASD 移动 · 拖动转头 · Q 降 E 升 · Shift 加速</div>}
        {notice && <div role="status" className="hud-panel winter-note">{notice}</div>}
        {menu ? (
          <section className="hud-panel winter-card">
            <header>{menu === 'views' ? '探索小镇' : '场景设置'}
              <button className="hud-button" aria-label="关闭菜单" onClick={() => setMenu(null)}><X /></button>
            </header>
            {menu === 'views' ? (
              <div className="grid grid-cols-2 gap-1">
                {(Object.keys(views) as Place[]).map(place =>
                  <button key={place} disabled={runtime.paused} className="hud-button" onClick={() => act(place)}>{views[place][0]}</button>)}
                <button className="hud-button" disabled={runtime.paused} onClick={() => act('gift')}><Gift />打开礼物</button>
                <button className="hud-button" disabled={runtime.paused} onClick={() => act('star')}><Star />点亮星星</button>
              </div>
            ) : <>
              <p>{runtime.backend === 'webgpu' ? 'WebGPU' : 'WebGL2'} · {economy ? '轻量画质' : '标准画质'}</p>
              <label className="flex items-center gap-2 pt-3"><input type="checkbox" checked={economy}
                onChange={e => setEconomy(e.target.checked)} />轻量画质 · 减少雪花，关闭辉光与反射</label>
              <label className="flex items-center gap-2 py-3"><input type="checkbox" checked={reduced}
                onChange={e => setReduced(e.target.checked)} />减少动态效果 · 关闭步行起伏，跳过开场</label>
              <p>室外拖动转头，滚轮或双指开合前后移动。WASD 或方向键移动，Shift 加速，Q 降 E 升。触屏用左侧摇杆移动、右侧箭头升降。「步行」落到街面，定位键回广场。室内拖动环视、缩放。按 H 隐藏界面，按 R 重播。</p>
            </>}
          </section>
        ) : panel && (
          <section className="hud-panel winter-card" aria-live="polite">
            <header>{panel === 'gift' ? 'Merry Christmas' : views[panel][0]}
              <button className="hud-button" onClick={() => act('back')}>
                {panel === 'gift' ? <><X />关闭</> : <><ArrowLeft />返回</>}
              </button>
            </header>
            <p>{panel === 'gift' ? '但愿这个冬天，爱与好运同在。祝眉目舒展，顺问冬安。' : views[panel][1]}</p>
            {panel === 'post' && <button className="room-link" onClick={() => act('hall')}>进入邮局大厅<ChevronRight /></button>}
            {(panel === 'market' || panel === 'stalls') && <button className="hud-button" onClick={() => act('bakery')}>进入面包房<ChevronRight /></button>}
            {panel === 'market' && <button className="hud-button" onClick={() => act('stalls')}>走进摊街<ChevronRight /></button>}
            {panel === 'stalls' && <div className="flex items-center justify-between">
              <button className="hud-button" disabled={!stop || runtime.paused} onClick={() => act('reverse')}>后退</button>
              <span>{stop === null ? '前往摊街…' : `${stop + 1} / 6`}</span>
              <button className="hud-button" disabled={stop === null || stop === 5 || runtime.paused} onClick={() => act('forward')}>前进</button>
            </div>}
            {panel === 'cabin' && <Link className="room-link" to="/parlour"><House />进入壁炉小屋<ChevronRight /></Link>}
          </section>
        )}
        <div className="town-dock hud-panel flex items-center">
          <Link className="room-link" to="/parlour" aria-label="壁炉小屋" title="松影平安夜 · xuxufei12"><House /><span>壁炉小屋</span><ChevronRight /></Link>
          {!runtime.cinematicEnded &&
            <button className="hud-button" disabled={runtime.paused} aria-label="跳过" onClick={() => act('skip')}><SkipForward /><span>跳过</span></button>}
          {!indoor && runtime.cinematicEnded && <>
            <button className="hud-button roam-walk" disabled={runtime.paused} onClick={() => act('walk')} title="落到街面，沿当前方向步行"><Footprints />步行</button>
            <button className="hud-button" disabled={runtime.paused} aria-label="回到广场" title="回到广场" onClick={() => act('skip')}><LocateFixed /></button>
          </>}
          <button className="hud-button" aria-expanded={menu === 'views'} onClick={() => setMenu(menu === 'views' ? null : 'views')}>
            <Compass />探索
          </button>
          <button className="hud-button" title="保存无界面截图" aria-label="截图" onClick={capture}><Camera /></button>
          <button className="hud-button" aria-label="设置" aria-expanded={menu === 'settings'}
            onClick={() => setMenu(menu === 'settings' ? null : 'settings')}><Settings2 /></button>
        </div>
      </div>
    )}
  </>;
}
