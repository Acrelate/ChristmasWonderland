import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { getSceneById } from '@/app/scene-registry';
import SceneShell from '@/components/SceneShell';

export default function SceneRoutePage() {
  const { sceneId } = useParams();
  const scene = getSceneById(sceneId ?? "snowy-christmas-eve");

  if (!scene) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-6">
        <p className="font-mono text-[12px] tracking-[0.2em] text-ink-faint">WORK NOT FOUND</p>
        <h1 className="text-2xl font-medium tracking-[-0.02em]">This world has not been dreamed up yet.</h1>
        <Link to="/gallery" className="hud-button hud-panel rounded-xl px-4 text-[13px]">
          <ArrowLeft className="size-4" /> Back to the gallery
        </Link>
      </div>
    );
  }

  return <SceneShell key={scene.meta.id} scene={scene} />;
}
