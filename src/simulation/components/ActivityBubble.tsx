import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getBubbleTexture, resolveCharacterBubble } from '../controllers/bubbleController';
import { BubbleDisplayMode, BubbleIconType, CharacterRuntime } from '../types';

interface ActivityBubbleProps {
  runtime: CharacterRuntime;
  bubbleMode: BubbleDisplayMode;
}

const BASE_WIDTH = 0.96;
const BASE_HEIGHT = 0.765;
const BASE_HEAD_CLEARANCE_Y = 1.66;

export const ActivityBubble: React.FC<ActivityBubbleProps> = ({ runtime, bubbleMode }) => {
  const spriteRef = useRef<THREE.Sprite>(null);
  const matRef = useRef<THREE.SpriteMaterial>(null);

  const activeIconRef = useRef<BubbleIconType | null>(null);
  const opacityRef = useRef(0);
  const popScaleRef = useRef(0.74);

  const phaseSeed = useMemo(() => {
    const id = runtime.profile.id;
    return (id.charCodeAt(0) + id.charCodeAt(id.length - 1)) * 0.37;
  }, [runtime.profile.id]);
  const worldPosScratch = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ clock, camera }, delta) => {
    const sprite = spriteRef.current;
    const mat = matRef.current;
    if (!sprite || !mat) return;

    const safeDelta = Math.min(delta, 0.05);
    const elapsed = clock.getElapsedTime();
    const nextIcon = resolveCharacterBubble(runtime, elapsed, bubbleMode);

    if (nextIcon !== null && nextIcon !== activeIconRef.current) {
      activeIconRef.current = nextIcon;
      const tex = getBubbleTexture(nextIcon);
      if (mat.map !== tex) {
        mat.map = tex;
        mat.needsUpdate = true;
      }
      // Subtle pop when transitioning between activity icons
      popScaleRef.current = Math.min(popScaleRef.current, 0.85);
    } else if (nextIcon === null) {
      activeIconRef.current = null;
    }

    const targetOpacity = nextIcon !== null ? 1 : 0;
    const targetScale = nextIcon !== null ? 1 : 0.74;

    opacityRef.current = THREE.MathUtils.damp(opacityRef.current, targetOpacity, 10, safeDelta);
    popScaleRef.current = THREE.MathUtils.damp(popScaleRef.current, targetScale, 12, safeDelta);

    const visible = opacityRef.current > 0.02;
    sprite.visible = visible;
    if (!visible) return;

    // Keep bubble crisp & clearly readable whether zoomed out to Full Office or focused on a desk
    let zoomAdapt = 1;
    if (camera instanceof THREE.OrthographicCamera) {
      zoomAdapt = THREE.MathUtils.clamp(24 / Math.max(camera.zoom, 10), 0.72, 1.38);
    } else {
      sprite.getWorldPosition(worldPosScratch);
      const dist = camera.position.distanceTo(worldPosScratch);
      zoomAdapt = THREE.MathUtils.clamp(Math.sqrt(dist / 48), 0.72, 1.42);
    }

    mat.opacity = opacityRef.current;
    sprite.position.y = BASE_HEAD_CLEARANCE_Y + Math.sin(elapsed * 2.4 + phaseSeed) * 0.026;
    sprite.scale.set(
      BASE_WIDTH * popScaleRef.current * zoomAdapt,
      BASE_HEIGHT * popScaleRef.current * zoomAdapt,
      1,
    );
  });

  return (
    <sprite ref={spriteRef} position={[0, BASE_HEAD_CLEARANCE_Y, 0]} visible={false} renderOrder={6}>
      <spriteMaterial ref={matRef} transparent depthWrite={false} depthTest toneMapped={false} opacity={0} />
    </sprite>
  );
};
