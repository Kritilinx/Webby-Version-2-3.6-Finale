import { CharacterRuntime } from '../types';

/**
 * Modular Energy System:
 * Manages stamina drain during focused work/movement and recovery during coffee/sofa rest.
 */
export function updateCharacterEnergy(char: CharacterRuntime, dt: number): void {
  if (
    char.state === 'WORKING' ||
    char.state === 'MEETING' ||
    char.state === 'READING' ||
    char.state === 'THINKING'
  ) {
    const drainRate =
      char.profile.personality === 'diligent'
        ? 1.45
        : char.profile.personality === 'active'
          ? 2.1
          : 1.75;
    char.energy = Math.max(8, char.energy - drainRate * dt);
  } else if (char.state === 'RESTING' || char.state === 'DRINKING') {
    const gainRate = char.state === 'RESTING' ? 7.8 : 3.2;
    char.energy = Math.min(100, char.energy + gainRate * dt);
  } else if (char.isMoving) {
    char.energy = Math.max(8, char.energy - 0.55 * dt);
  }
}

export function isCharacterTired(char: CharacterRuntime): boolean {
  const threshold = char.profile.personality === 'diligent' ? 24 : 33;
  return (
    char.energy <= threshold &&
    (char.state === 'WORKING' || char.state === 'THINKING' || char.state === 'READING')
  );
}

export function isCharacterRested(char: CharacterRuntime): boolean {
  return char.energy >= 85;
}
