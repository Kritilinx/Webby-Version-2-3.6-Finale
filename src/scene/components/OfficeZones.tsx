import React, { useMemo } from 'react';
import * as THREE from 'three';
import { OFFICE_ZONES, PALETTE, ZoneId } from '../constants/officeData';
import { WORKSTATIONS, transformLocalToWorld } from '../constants/workstations';
import { getRoundedBoxGeometry, getOvalDiscGeometry } from '../utils/geometry';
import { getMatteMaterial } from '../utils/materials';
import { getWovenRugTexture } from '../utils/textures';
import {
  WorkstationDesk,
  ReceptionCounter,
  DeskAccessories,
  MiniSucculent,
} from './furniture/DeskAndWorkstation';
import { OfficeChair, MeetingChair, CozySofa, ReadingPouf } from './furniture/Seating';
import {
  Bookshelf,
  StorageCabinet,
  SupplyShelfUnit,
  RollingSupplyCart,
  MeetingTable,
  PresentationDisplay,
  Whiteboard,
  WallMoodboard,
} from './furniture/StorageAndWalls';
import {
  TopiaryTree,
  PottedLeafyPlant,
  FloorLamp,
  KitchenetteCounter,
} from './furniture/PlantsAndDecor';

const WovenRug: React.FC<{
  position: [number, number, number];
  width: number;
  depth: number;
  baseColor: string;
  trimColor: string;
  pattern?: 'solid' | 'dots' | 'stripes';
  oval?: boolean;
}> = ({ position, width, depth, baseColor, trimColor, pattern = 'solid', oval = false }) => {
  const geo = useMemo(
    () => (oval ? getOvalDiscGeometry(width, 0.025, depth, 0.01) : getRoundedBoxGeometry(width, 0.024, depth, 0.22, 0.008)),
    [width, depth, oval],
  );
  const mat = useMemo(() => {
    const tex = getWovenRugTexture(baseColor, trimColor, pattern);
    return new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.92,
      metalness: 0,
    });
  }, [baseColor, trimColor, pattern]);

  return <mesh geometry={geo} material={mat} position={position} receiveShadow />;
};

const ZoneInteractiveFloorPad: React.FC<{
  zoneId: ZoneId;
  center: [number, number, number];
  size: [number, number];
  accentColor: string;
  isSelected: boolean;
  isHovered: boolean;
  onSelect: (id: ZoneId) => void;
  onHover: (id: ZoneId | null) => void;
}> = ({ zoneId, center, size, accentColor, isSelected, isHovered, onSelect, onHover }) => {
  const [w, d] = size;
  const active = isSelected || isHovered;

  return (
    <group position={center}>
      {/* Subtle highlighted perimeter pad when hovered or selected */}
      {active && (
        <mesh position={[0, 0.006, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
          <planeGeometry args={[w, d]} />
          <meshBasicMaterial
            color={accentColor}
            transparent
            opacity={isSelected ? 0.16 : 0.09}
            depthWrite={false}
          />
        </mesh>
      )}
      {/* Invisible click/hover hit plane */}
      <mesh
        position={[0, 0.03, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(zoneId);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
          onHover(zoneId);
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          document.body.style.cursor = 'auto';
          onHover(null);
        }}
      >
        <planeGeometry args={[w, d]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
};

export const OfficeZones: React.FC<{
  selectedZone: ZoneId | null;
  hoveredZone: ZoneId | null;
  whiteboardHasUnread?: boolean;
  onSelectZone: (id: ZoneId) => void;
  onHoverZone: (id: ZoneId | null) => void;
  onOpenWhiteboard?: () => void;
  onHoverWhiteboard?: (hovered: boolean) => void;
  onOpenNewTask?: () => void;
  onHoverReceptionDesk?: (hovered: boolean) => void;
}> = ({
  selectedZone,
  hoveredZone,
  whiteboardHasUnread = false,
  onSelectZone,
  onHoverZone,
  onOpenWhiteboard,
  onHoverWhiteboard,
  onOpenNewTask,
  onHoverReceptionDesk,
}) => {
  const roundSideTableGeo = useMemo(() => getOvalDiscGeometry(0.64, 0.06, 0.64, 0.02), []);
  const coffeeTableTopGeo = useMemo(() => getOvalDiscGeometry(1.55, 0.08, 0.98, 0.03), []);
  const woodMat = useMemo(() => getMatteMaterial(PALETTE.warmOak, 0.7, 0.04), []);
  const lightWoodMat = useMemo(() => getMatteMaterial(PALETTE.lightWood, 0.68, 0.04), []);

  const renderStandardWorkstation = (stationId: string) => {
    const ws = WORKSTATIONS.find((w) => w.id === stationId);
    if (!ws) return null;
    const chairPos = transformLocalToWorld(ws.deskPosition, ws.deskRotationY, ws.chairLocalOffset);
    const chairRotY = ws.deskRotationY + ws.chairLocalYaw;
    return (
      <React.Fragment key={ws.id}>
        {ws.isReception ? (
          <ReceptionCounter
            position={ws.deskPosition}
            rotationY={ws.deskRotationY}
            onClick={onOpenNewTask}
            onHoverChange={onHoverReceptionDesk}
          />
        ) : (
          <WorkstationDesk
            position={ws.deskPosition}
            rotationY={ws.deskRotationY}
            width={ws.deskWidth}
            depth={ws.deskDepth}
            topColor={ws.topColor}
            legColor={ws.legColor}
            screenVariant={ws.screenVariant === 'reception' ? 'workspace' : ws.screenVariant}
            dualMonitor={ws.dualMonitor}
            isExecutive={ws.isExecutive}
            isCreative={ws.isCreative}
            lampColor={ws.lampColor}
          />
        )}
        <OfficeChair
          position={chairPos}
          rotationY={chairRotY}
          cushionColor={ws.chairColor}
          isExecutive={ws.isExecutive}
        />
      </React.Fragment>
    );
  };

  return (
    <group>
      {/* Interactive Zone Hit-Pads */}
      {OFFICE_ZONES.map((z) => (
        <ZoneInteractiveFloorPad
          key={z.id}
          zoneId={z.id}
          center={z.bounds.center}
          size={z.bounds.size}
          accentColor={z.accentColor}
          isSelected={selectedZone === z.id}
          isHovered={hoveredZone === z.id}
          onSelect={onSelectZone}
          onHover={onHoverZone}
        />
      ))}

      {/* ============================================================
          A. RECEPTION AREA (Front-Center Entrance)
          ============================================================ */}
      <group>
        <WovenRug
          position={[-2.1, 0.008, 7.6]}
          width={5.6}
          depth={4.6}
          baseColor="#a7c96f"
          trimColor="#f4eedc"
          pattern="dots"
        />
        {renderStandardWorkstation('reception_desk')}

        {/* Visitor seating bench on West side facing East */}
        <CozySofa
          position={[-4.5, 0, 7.8]}
          rotationY={Math.PI / 2}
          width={2.1}
          frameColor={PALETTE.wickerTan}
          cushionColor={PALETTE.warmWhite}
          pillowColor={PALETTE.sageGreen}
        />
        {/* Side table with succulent & magazines */}
        <group position={[-4.4, 0, 9.5]}>
          <mesh position={[0, 0.24, 0]} material={woodMat} castShadow>
            <cylinderGeometry args={[0.06, 0.08, 0.48, 12]} />
          </mesh>
          <mesh geometry={roundSideTableGeo} material={lightWoodMat} position={[0, 0.46, 0]} castShadow receiveShadow />
          <MiniSucculent position={[0, 0.52, 0]} />
        </group>

        {/* Entrance plants */}
        <TopiaryTree position={[-4.6, 0, 5.3]} scale={0.95} withFlowers />
        <TopiaryTree position={[0.7, 0, 5.4]} scale={0.92} potColor={PALETTE.sageGreen} />
        <PottedLeafyPlant position={[0.6, 0, 9.7]} scale={0.9} />
      </group>

      {/* ============================================================
          B. DIRECTOR AREA (Back-West Elevated Suite)
          ============================================================ */}
      <group>
        <WovenRug
          position={[-9.5, 0.248, -6.5]}
          width={5.4}
          depth={4.6}
          baseColor="#e6c89c"
          trimColor="#d9825b"
          pattern="solid"
        />
        {/* Executive Desk & High-back Chair (Y = 0.24 platform height) */}
        {renderStandardWorkstation('director_desk')}

        {/* Visitor chairs in front of Director desk */}
        <MeetingChair position={[-10.2, 0.24, -4.6]} rotationY={Math.PI} cushionColor={PALETTE.warmWhite} />
        <MeetingChair position={[-8.8, 0.24, -4.6]} rotationY={Math.PI} cushionColor={PALETTE.warmWhite} />

        {/* Twin Bookshelves along North Wall */}
        <Bookshelf position={[-11.8, 0.24, -10.1]} width={1.75} height={2.35} />
        <Bookshelf position={[-7.6, 0.24, -10.1]} width={1.75} height={2.35} />

        {/* Potted corner tree */}
        <TopiaryTree position={[-12.6, 0.24, -3.6]} scale={1.05} withFlowers />
      </group>

      {/* ============================================================
          C. OPEN WORKSPACE (Central 4-Desk Pod)
          ============================================================ */}
      <group>
        <WovenRug
          position={[-0.3, 0.008, -4.0]}
          width={8.0}
          depth={7.6}
          baseColor="#a3c478"
          trimColor="#faf6ee"
          pattern="stripes"
        />

        {/* Central low acoustic planter divider between North & South desk rows */}
        <group position={[-0.3, 0, -4.05]}>
          <mesh
            geometry={getRoundedBoxGeometry(5.6, 0.92, 0.28, 0.08, 0.02)}
            material={getMatteMaterial(PALETTE.sageGreen, 0.82, 0.02)}
            castShadow
            receiveShadow
          />
          <MiniSucculent position={[-2.1, 0.92, 0]} potColor={PALETTE.warmWhite} />
          <MiniSucculent position={[0, 0.92, 0]} potColor={PALETTE.terracottaPot} />
          <MiniSucculent position={[2.1, 0.92, 0]} potColor={PALETTE.warmWhite} />
        </group>

        {/* North & South Row Desks rendered from standardized WORKSTATIONS registry */}
        {renderStandardWorkstation('ws_nw')}
        {renderStandardWorkstation('ws_ne')}
        {renderStandardWorkstation('ws_sw')}
        {renderStandardWorkstation('ws_se')}

        {/* Workspace Storage Credenzas & Corner Plants */}
        <StorageCabinet position={[-3.6, 0, 1.0]} width={1.55} height={0.9} bodyColor={PALETTE.warmWhite} />
        <StorageCabinet position={[3.0, 0, 1.0]} width={1.55} height={0.9} bodyColor={PALETTE.softBeige} />
        <MiniSucculent position={[-3.6, 0.9, 1.0]} potColor={PALETTE.sageGreen} />
        <PottedLeafyPlant position={[4.1, 0, -9.6]} scale={1.0} />
      </group>

      {/* ============================================================
          D. MEETING ROOM (Back-East Collaboration Suite)
          ============================================================ */}
      <group>
        <WovenRug
          position={[9.2, 0.008, -6.5]}
          width={6.6}
          depth={5.6}
          baseColor="#a8cbe0"
          trimColor="#faf6ee"
          oval
        />
        <MeetingTable position={[9.2, 0, -6.4]} />

        {/* 6 Cushioned Meeting Chairs around the oval table */}
        <MeetingChair position={[8.2, 0, -7.8]} cushionColor={PALETTE.warmWhite} />
        <MeetingChair position={[10.2, 0, -7.8]} cushionColor={PALETTE.warmWhite} />
        <MeetingChair position={[8.2, 0, -5.0]} rotationY={Math.PI} cushionColor={PALETTE.softBlue} />
        <MeetingChair position={[10.2, 0, -5.0]} rotationY={Math.PI} cushionColor={PALETTE.softBlue} />
        <MeetingChair position={[6.7, 0, -6.4]} rotationY={Math.PI / 2} cushionColor={PALETTE.sageGreen} />
        <MeetingChair position={[11.7, 0, -6.4]} rotationY={-Math.PI / 2} cushionColor={PALETTE.sageGreen} />

        {/* Large Presentation Display on North Wall */}
        <PresentationDisplay position={[9.2, 1.65, -10.58]} />

        {/* Whiteboard with sticky notes on West Partition facing East (+X) */}
        <Whiteboard
          position={[5.25, 1.45, -8.2]}
          rotationY={Math.PI / 2}
          hasUnreadReports={whiteboardHasUnread}
          onClick={onOpenWhiteboard}
          onHoverChange={onHoverWhiteboard}
        />

        <TopiaryTree position={[12.8, 0, -9.8]} scale={0.95} potColor={PALETTE.warmWhite} />
      </group>

      {/* ============================================================
          E. RESEARCH CORNER (West-Center Library Nook)
          ============================================================ */}
      <group>
        <WovenRug
          position={[-9.8, 0.008, 1.1]}
          width={6.0}
          depth={4.8}
          baseColor="#e6d6bc"
          trimColor="#c9935b"
          pattern="dots"
        />
        {/* Tall Bookshelves along West Wall */}
        <Bookshelf position={[-13.0, 0, -0.5]} rotationY={Math.PI / 2} width={1.85} height={2.35} />
        <Bookshelf position={[-13.0, 0, 2.0]} rotationY={Math.PI / 2} width={1.85} height={2.35} />

        {/* Research Workstation facing East (+X) */}
        {renderStandardWorkstation('research_desk')}

        {/* Research Storage Cabinet & Reading Pouf */}
        <StorageCabinet position={[-7.5, 0, -1.6]} width={1.55} height={0.94} bodyColor={PALETTE.sageGreen} />
        <DeskAccessories position={[-7.6, 0.94, -1.6]} mugColor={PALETTE.apricotCushion} />
        <ReadingPouf position={[-7.6, 0, 2.8]} color={PALETTE.gentleOrange} />
        <PottedLeafyPlant position={[-12.8, 0, 3.6]} scale={0.85} potColor={PALETTE.terracottaPot} />
      </group>

      {/* ============================================================
          F. CREATIVE CORNER (South-West Design Studio)
          ============================================================ */}
      <group>
        <WovenRug
          position={[-9.8, 0.008, 7.6]}
          width={6.0}
          depth={4.6}
          baseColor="#f0bfa0"
          trimColor="#faf6ee"
          pattern="stripes"
        />
        {/* Dual-Monitor Creative Workstation facing East (+X) */}
        {renderStandardWorkstation('creative_desk')}

        {/* Inspiration Moodboard on West Wall */}
        <WallMoodboard position={[-13.58, 1.65, 7.6]} rotationY={Math.PI / 2} />

        {/* Flat-file Creative Cabinet & Plants */}
        <StorageCabinet position={[-7.5, 0, 9.6]} rotationY={Math.PI} width={1.6} height={0.82} bodyColor={PALETTE.skyBlue} />
        <TopiaryTree position={[-12.6, 0, 9.8]} scale={0.88} withFlowers />
      </group>

      {/* ============================================================
          G. BREAK ROOM (South-East Cozy Lounge & Kitchenette)
          ============================================================ */}
      <group>
        <WovenRug
          position={[6.3, 0.008, 7.5]}
          width={6.4}
          depth={4.6}
          baseColor="#f2c9a0"
          trimColor="#faf6ee"
          oval
        />
        {/* Cozy L-shaped Lounge Sofas (both angled openly toward camera) */}
        <CozySofa
          position={[3.8, 0, 7.7]}
          rotationY={Math.PI / 2}
          width={2.35}
          frameColor={PALETTE.wickerTan}
          cushionColor={PALETTE.warmWhite}
          pillowColor={PALETTE.gentleOrange}
        />
        <CozySofa
          position={[6.4, 0, 5.15]}
          rotationY={0}
          width={2.15}
          frameColor={PALETTE.wickerTan}
          cushionColor={PALETTE.warmWhite}
          pillowColor={PALETTE.sageGreen}
        />

        {/* Pebble Coffee Table */}
        <group position={[6.3, 0, 7.6]}>
          {[
            [-0.48, -0.26],
            [0.48, -0.26],
            [-0.48, 0.26],
            [0.48, 0.26],
          ].map(([lx, lz], i) => (
            <mesh key={i} position={[lx, 0.18, lz]} material={woodMat} castShadow>
              <cylinderGeometry args={[0.038, 0.028, 0.36, 10]} />
            </mesh>
          ))}
          <mesh geometry={coffeeTableTopGeo} material={lightWoodMat} position={[0, 0.35, 0]} castShadow receiveShadow />
          <DeskAccessories position={[-0.22, 0.43, 0.05]} mugColor={PALETTE.sageGreen} includeBooks />
        </group>

        {/* Sage Kitchenette Counter with Espresso Coffee Machine */}
        <KitchenetteCounter position={[10.5, 0, 4.55]} rotationY={0} />

        {/* Floor Lamp & Lush Plants */}
        <FloorLamp position={[3.3, 0, 9.7]} />
        <TopiaryTree position={[12.5, 0, 9.4]} scale={1.02} potColor={PALETTE.terracottaPot} withFlowers />
        <PottedLeafyPlant position={[12.6, 0, 5.8]} scale={0.92} />
      </group>

      {/* ============================================================
          H. STORAGE AREA (East-Center Utility Bay)
          ============================================================ */}
      <group>
        <WovenRug
          position={[9.5, 0.008, 0.6]}
          width={6.4}
          depth={4.2}
          baseColor="#ded4c2"
          trimColor="#b8aa95"
          pattern="solid"
        />
        {/* Tall Open Supply Shelves positioned along North & West of bay for clean isometric sightline */}
        <SupplyShelfUnit position={[8.6, 0, -1.65]} width={2.1} />
        <SupplyShelfUnit position={[11.2, 0, -1.65]} width={2.1} />

        {/* Tall Supply Cabinet along West edge of Storage Bay */}
        <StorageCabinet
          position={[6.2, 0, 0.6]}
          rotationY={Math.PI / 2}
          width={1.9}
          height={1.45}
          bodyColor={PALETTE.warmWhite}
          topColor={PALETTE.warmOak}
        />

        {/* Rolling Supply Cart & Potted Plant */}
        <RollingSupplyCart position={[10.2, 0, 1.5]} rotationY={-0.25} />
        <PottedLeafyPlant position={[12.8, 0, 2.2]} scale={0.85} potColor={PALETTE.sageGreen} />
      </group>

      {/* ============================================================
          I. CONTENT PRODUCTION ROOM (East Wing Studio X:+14..+23)
          ============================================================ */}
      <group>
        <WovenRug
          position={[18.8, 0.008, -0.4]}
          width={7.2}
          depth={16.5}
          baseColor="#c9a87c"
          trimColor="#faf6ee"
          pattern="stripes"
        />

        {/* Content Manager Desk (Sora) */}
        {renderStandardWorkstation('content_manager_desk')}

        {/* 3 Isolated AI Writer Workstations (Curious Mind, Storyteller, Insight Hunter) */}
        {renderStandardWorkstation('writer_curious_desk')}
        {renderStandardWorkstation('writer_story_desk')}
        {renderStandardWorkstation('writer_insight_desk')}

        {/* Content Review Round Table + 4 Editorial Review Seats */}
        <group position={[17.0, 0, 3.2]}>
          <mesh position={[0, 0.36, 0]} material={woodMat} castShadow>
            <cylinderGeometry args={[0.1, 0.16, 0.72, 14]} />
          </mesh>
          <mesh
            geometry={getOvalDiscGeometry(1.8, 0.08, 1.3, 0.03)}
            material={lightWoodMat}
            position={[0, 0.74, 0]}
            castShadow
            receiveShadow
          />
          <DeskAccessories position={[0.18, 0.78, 0.08]} mugColor={PALETTE.gentleOrange} includeBooks />
        </group>
        <MeetingChair position={[17.0, 0, 2.15]} rotationY={0} cushionColor={PALETTE.softBlue} />
        <MeetingChair position={[17.0, 0, 4.25]} rotationY={Math.PI} cushionColor={PALETTE.apricotCushion} />
        <MeetingChair position={[15.7, 0, 3.2]} rotationY={Math.PI / 2} cushionColor={PALETTE.sageGreen} />
        <MeetingChair position={[18.3, 0, 3.2]} rotationY={-Math.PI / 2} cushionColor={PALETTE.warmWhite} />

        {/* Content Task Board & Presentation Screen on North Wall */}
        <PresentationDisplay position={[19.9, 1.65, -10.58]} />

        {/* Editorial Reference Bookshelf & Supplies Cabinet */}
        <StorageCabinet
          position={[16.6, 0, 9.5]}
          rotationY={Math.PI}
          width={1.8}
          height={0.95}
          bodyColor={PALETTE.warmWhite}
          topColor={PALETTE.warmOak}
        />
        <MiniSucculent position={[16.6, 0.95, 9.5]} potColor={PALETTE.terracottaPot} />
        <TopiaryTree position={[21.8, 0, -9.5]} scale={0.95} potColor={PALETTE.sageGreen} withFlowers />
        <PottedLeafyPlant position={[21.7, 0, 9.3]} scale={0.92} potColor={PALETTE.terracottaPot} />
      </group>
    </group>
  );
};

