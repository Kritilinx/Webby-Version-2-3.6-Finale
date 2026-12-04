import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { OfficeSimulationEngine } from '../engine/simulationEngine';
import { BubbleDisplayMode, CharacterSnapshot } from '../types';
import { StylizedCharacter } from './StylizedCharacter';

interface OfficeCharactersProps {
  engine: OfficeSimulationEngine;
  simSpeed: number;
  isPaused: boolean;
  bubbleMode: BubbleDisplayMode;
  selectedCharacterId: string | null;
  hoveredCharacterId: string | null;
  onSelectCharacter: (id: string) => void;
  onHoverCharacter: (id: string | null) => void;
  onSnapshotsUpdate: (snapshots: CharacterSnapshot[], clock: { time: string; period: string }) => void;
}

export const OfficeCharacters: React.FC<OfficeCharactersProps> = ({
  engine,
  simSpeed,
  isPaused,
  bubbleMode,
  selectedCharacterId,
  hoveredCharacterId,
  onSelectCharacter,
  onHoverCharacter,
  onSnapshotsUpdate,
}) => {
  const hudSyncAccum = useRef(0);

  useFrame((_, delta) => {
    const safeDelta = Math.min(delta, 0.05);
    if (!isPaused) {
      engine.step(safeDelta * simSpeed);
    }

    // Throttle React HUD snapshot synchronization (~3 times/sec) so React never re-renders at 60fps
    hudSyncAccum.current += safeDelta;
    if (hudSyncAccum.current >= 0.35) {
      hudSyncAccum.current = 0;
      onSnapshotsUpdate(engine.getSnapshots(), engine.getFormattedClock());
    }
  });

  return (
    <group>
      {engine.characters.map((char) => (
        <StylizedCharacter
          key={char.profile.id}
          runtime={char}
          bubbleMode={bubbleMode}
          isSelected={selectedCharacterId === char.profile.id}
          isHovered={hoveredCharacterId === char.profile.id}
          onSelect={onSelectCharacter}
          onHover={onHoverCharacter}
        />
      ))}
    </group>
  );
};
