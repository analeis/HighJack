/**
 * PixiJS board renderer.
 *
 * Renders the board from authoritative state only: the space list comes
 * from the server snapshot, tokens sit on server-reported positions, and
 * the active turn is highlighted. The client animates and draws; it never
 * decides where a token lands, what a roll was, or who owns a space.
 */
import { Application, Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { Ticker } from 'pixi.js';
import type { UiPlayer, UiSpace, UiTurn } from '../state/game-store.ts';

/**
 * Literal mirror of the palette in packages/ui/src/styles/tokens.css. PixiJS
 * cannot read CSS custom properties, so these values are duplicated here and
 * held to the token file by the repository sanity gate. Do not edit by hand
 * without updating the tokens first.
 */
const COLOR = {
  ink950: 0x0b0a08,
  ink800: 0x1a1712,
  ink700: 0x241f18,
  ink600: 0x2e2820,
  ink500: 0x3a332a,
  paper100: 0xf2ece0,
  paper300: 0xcfc4b0,
  stone400: 0xa89d8b,
  stone500: 0x837a6b,
  brass400: 0xd9b877,
  brass500: 0xc39a52,
  brass600: 0x9c7638,
  brass700: 0x6f5226,
  baize500: 0x2e5c48,
  baize600: 0x234839,
  baize700: 0x1c3d30,
  oxblood500: 0x8a3a3a,
  violet500: 0x9c86d6,
} as const;

const DISPLAY_FONT = 'Fraunces Variable, Georgia, serif';
const UI_FONT = 'Instrument Sans Variable, system-ui, sans-serif';

// Player identity needs more hues than the material palette carries. The first
// entries are the shipped tokens; the rest are jewel companions chosen to stay
// distinguishable on the baize and are always paired with an initial.
const PLAYER_COLORS = [
  COLOR.brass500,
  COLOR.violet500,
  COLOR.baize500,
  COLOR.oxblood500,
  0x6aa9e0,
  0xe08ab4,
];

/** Player-chosen hue id → canvas colour. Unknown ids fall back by seat. */
const PLAYER_HUES: Record<string, number> = {
  brass: COLOR.brass500,
  violet: COLOR.violet500,
  baize: COLOR.baize500,
  oxblood: COLOR.oxblood500,
  azure: 0x6aa9e0,
  rose: 0xe08ab4,
};

const GROUP_COLORS = [
  COLOR.baize500,
  COLOR.brass500,
  COLOR.oxblood500,
  COLOR.violet500,
  COLOR.stone400,
  COLOR.paper300,
];

function groupColor(group: string): number {
  let hash = 0;
  for (const ch of group) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return GROUP_COLORS[hash % GROUP_COLORS.length] ?? COLOR.stone400;
}

interface Slot {
  cx: number;
  cy: number;
  tile: number;
  horizontal: boolean;
  /** Unit vector pointing from the tile toward the table centre. */
  inwardX: number;
  inwardY: number;
}

export interface BoardStageOptions {
  reducedMotion: boolean;
  onFps?: (fps: number) => void;
  onReady?: () => void;
}

export interface BoardStage {
  setBoard(spaces: readonly UiSpace[]): void;
  setTokens(players: readonly UiPlayer[]): void;
  setTurn(turn: UiTurn): void;
  destroy(): Promise<void>;
}

export async function createBoardStage(
  canvas: HTMLCanvasElement,
  opts: BoardStageOptions,
): Promise<BoardStage> {
  const app = new Application();
  await app.init({
    canvas,
    background: COLOR.ink950,
    antialias: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    autoDensity: true,
    resizeTo: canvas.parentElement ?? window,
  });

  const tableLayer = new Container();
  const tileLayer = new Container();
  const centerLayer = new Container();
  const tokenLayer = new Container();
  app.stage.addChild(tableLayer, tileLayer, centerLayer, tokenLayer);

  let spaces: readonly UiSpace[] = [];
  let players: readonly UiPlayer[] = [];
  let turn: UiTurn = {
    currentSeat: 0,
    phase: 'await_roll',
    round: 1,
    doublesStreak: 0,
    awardExtraRoll: false,
  };
  let slots: Slot[] = [];
  const tokens = new Map<string, Container>();

  const playerColor = (id: string | undefined): number => {
    if (!id) return COLOR.violet500;
    const idx = players.findIndex((p) => p.id === id);
    const chosen = idx >= 0 ? PLAYER_HUES[players[idx]?.color ?? ''] : undefined;
    return chosen ?? PLAYER_COLORS[Math.max(0, idx) % PLAYER_COLORS.length] ?? COLOR.violet500;
  };

  const label = (
    text: string,
    size: number,
    color: number,
    weight: '400' | '500' | '600' | '700' | '800',
  ): Text =>
    new Text({
      text,
      style: new TextStyle({
        fontFamily: UI_FONT,
        fontSize: size,
        fontWeight: weight,
        fill: color,
      }),
    });

  const layout = (): void => {
    tableLayer.removeChildren();
    tileLayer.removeChildren();
    centerLayer.removeChildren();
    tokenLayer.removeChildren();
    tokens.clear();

    const w = app.screen.width;
    const h = app.screen.height;
    if (spaces.length === 0) return;

    const perSide = Math.max(1, Math.ceil(spaces.length / 4));
    const side = Math.max(160, Math.min(w * 0.96, h * 0.96));
    const tile = side / (perSide + 1);
    const thickness = tile * 0.8;
    const x0 = w / 2 - side / 2;
    const y0 = h / 2 - side / 2;
    const inner = side - thickness;

    // The table: a baize field inside a brass hairline, sitting on ink.
    tableLayer.addChild(
      new Graphics()
        .roundRect(x0 + thickness / 2, y0 + thickness / 2, inner, inner, tile * 0.35)
        .fill(COLOR.baize700)
        .stroke({ width: 1.5, color: COLOR.brass700, alpha: 0.8 }),
    );
    tableLayer.addChild(
      new Graphics()
        .roundRect(
          x0 + thickness / 2 + 5,
          y0 + thickness / 2 + 5,
          inner - 10,
          inner - 10,
          tile * 0.3,
        )
        .stroke({ width: 1, color: COLOR.brass600, alpha: 0.35 }),
    );

    slots = spaces.map((_, i) => {
      const sideIndex = Math.floor(i / perSide);
      const posInSide = i % perSide;
      let cx = 0;
      let cy = 0;
      let horizontal = true;
      let inwardX = 0;
      let inwardY = 0;
      if (sideIndex === 0) {
        cx = x0 + (posInSide + 0.5) * tile;
        cy = y0 + thickness / 2;
        inwardY = 1;
      } else if (sideIndex === 1) {
        cx = x0 + side - thickness / 2;
        cy = y0 + (posInSide + 0.5) * tile;
        horizontal = false;
        inwardX = -1;
      } else if (sideIndex === 2) {
        cx = x0 + side - (posInSide + 0.5) * tile;
        cy = y0 + side - thickness / 2;
        inwardY = -1;
      } else {
        cx = x0 + thickness / 2;
        cy = y0 + side - (posInSide + 0.5) * tile;
        horizontal = false;
        inwardX = 1;
      }
      return { cx, cy, tile, horizontal, inwardX, inwardY };
    });

    const activeSeat = turn.phase === 'turn_over' ? -1 : turn.currentSeat;
    const activePlayer = players.find((p) => p.seat === activeSeat);

    spaces.forEach((space, i) => {
      const slot = slots[i];
      if (!slot) return;
      const w2 = slot.horizontal ? tile : thickness;
      const h2 = slot.horizontal ? thickness : tile;
      const active = activePlayer?.position === i;
      const band = space.kind === 'property' ? groupColor(space.group) : null;
      const fill =
        space.kind === 'go'
          ? COLOR.brass700
          : space.kind === 'tax'
            ? COLOR.oxblood500
            : space.owned
              ? COLOR.ink600
              : space.kind === 'neutral'
                ? COLOR.ink700
                : COLOR.ink800;

      const g = new Graphics()
        .roundRect(-w2 / 2 + 1, -h2 / 2 + 1, w2 - 2, h2 - 2, 4)
        .fill(fill)
        .stroke({
          width: active ? 2.5 : 1,
          color: active ? COLOR.brass400 : space.kind === 'go' ? COLOR.brass500 : COLOR.ink500,
          alpha: active ? 1 : 0.9,
        });
      g.position.set(slot.cx, slot.cy);
      tileLayer.addChild(g);

      // The group band sits on the table edge of the tile, like the printed
      // colour strip on a real board. Ownership adds a brass pin rather than
      // replacing the band, so group and owner stay separate facts.
      if (band !== null) {
        const bandW = slot.horizontal ? w2 - 4 : Math.max(4, h2 * 0.16);
        const bandH = slot.horizontal ? Math.max(4, h2 * 0.16) : h2 - 4;
        const bg = new Graphics().roundRect(-bandW / 2, -bandH / 2, bandW, bandH, 2).fill(band);
        bg.alpha = space.owned ? 1 : 0.75;
        bg.position.set(
          slot.cx + slot.inwardX * (slot.horizontal ? 0 : (w2 - bandW) / 2 - 2),
          slot.cy + slot.inwardY * (slot.horizontal ? (h2 - bandH) / 2 - 2 : 0),
        );
        tileLayer.addChild(bg);
      }

      const text =
        space.kind === 'property' ? space.price.toLocaleString('en-US') : space.kind.toUpperCase();
      const tileLabel = label(
        text,
        Math.max(8, Math.min(12, tile * 0.22)),
        space.kind === 'go' ? COLOR.ink950 : COLOR.paper300,
        '600',
      );
      tileLabel.anchor.set(0.5);
      tileLabel.position.set(
        slot.cx - slot.inwardX * tile * 0.08,
        slot.cy - slot.inwardY * tile * 0.08,
      );
      tileLayer.addChild(tileLabel);

      // Ownership has a non-colour channel: a pin plus the owner's initial,
      // matching the initials on the player tokens.
      if (space.owned) {
        const owner = players.find((p) => p.id === space.owner);
        const pinSize = Math.max(7, tile * 0.18);
        const pinX =
          slot.cx - slot.inwardX * (slot.horizontal ? w2 / 2 - pinSize : w2 / 2 - pinSize);
        const pinY =
          slot.cy - slot.inwardY * (slot.horizontal ? h2 / 2 - pinSize : h2 / 2 - pinSize);
        const pin = new Graphics()
          .circle(0, 0, pinSize / 2)
          .fill(playerColor(space.owner))
          .stroke({ width: 1, color: COLOR.paper100 });
        pin.position.set(pinX, pinY);
        tileLayer.addChild(pin);
        const initial = label(
          (owner?.name ?? '?').slice(0, 1).toUpperCase(),
          pinSize * 0.7,
          COLOR.ink950,
          '800',
        );
        initial.anchor.set(0.5);
        initial.position.set(pinX, pinY);
        tileLayer.addChild(initial);
      }
    });

    // The table's centre is a readout, not decoration: round and whose turn.
    const medallion = new Graphics()
      .circle(w / 2, h / 2, Math.min(inner * 0.28, tile * 2.2))
      .fill(COLOR.baize600)
      .stroke({ width: 1, color: COLOR.brass600, alpha: 0.5 });
    centerLayer.addChild(medallion);

    const roundLabel = label(`ROUND ${turn.round}`, Math.max(9, tile * 0.2), COLOR.paper300, '600');
    roundLabel.anchor.set(0.5);
    roundLabel.position.set(w / 2, h / 2 - Math.max(12, tile * 0.3));
    centerLayer.addChild(roundLabel);

    const turnName = activePlayer?.name ?? 'The table';
    const turnLabel = new Text({
      text: turnName,
      style: new TextStyle({
        fontFamily: DISPLAY_FONT,
        fontSize: Math.max(16, Math.min(34, tile * 0.75)),
        fontWeight: '500',
        fill: COLOR.paper100,
      }),
    });
    turnLabel.anchor.set(0.5);
    turnLabel.position.set(w / 2, h / 2 + Math.max(4, tile * 0.12));
    centerLayer.addChild(turnLabel);

    if (turn.phase !== 'turn_over' && activePlayer) {
      const phaseLabel = label(
        turn.phase === 'await_buy_decision' ? 'BUY OR PASS' : 'TO ROLL',
        Math.max(8, tile * 0.17),
        COLOR.brass400,
        '600',
      );
      phaseLabel.anchor.set(0.5);
      phaseLabel.position.set(w / 2, h / 2 + Math.max(22, tile * 0.5));
      centerLayer.addChild(phaseLabel);
    }

    players.forEach((player, idx) => {
      const slot = slots[player.position];
      if (!slot) return;
      const node = new Container();
      const r = Math.max(6, slot.tile * 0.17);
      const isTurn =
        player.seat === activeSeat && player.status === 'active' && turn.phase !== 'turn_over';

      // The turn ring is part of layout(), so it survives reduced motion.
      if (isTurn) {
        node.addChild(
          new Graphics().circle(0, 0, r + 4).stroke({ width: 2.5, color: COLOR.brass400 }),
        );
      }
      node.addChild(
        new Graphics()
          .circle(0, 0, r)
          .fill(playerColor(player.id))
          .stroke({ width: 2, color: COLOR.paper100 }),
      );
      const initial = label(
        player.name.slice(0, 1).toUpperCase(),
        Math.max(9, r * 0.95),
        COLOR.ink950,
        '800',
      );
      initial.anchor.set(0.5);
      node.addChild(initial);

      const spread = Math.max(8, slot.tile * 0.18);
      const k = (idx % 4) - 1.5;
      node.position.set(
        slot.horizontal ? slot.cx + k * spread : slot.cx,
        slot.horizontal ? slot.cy : slot.cy + k * spread,
      );
      if (player.status !== 'active') node.alpha = 0.35;
      tokenLayer.addChild(node);
      tokens.set(player.id, node);
    });
  };

  const onResize = (): void => layout();
  window.addEventListener('resize', onResize);

  if (!opts.reducedMotion) {
    app.ticker.add((ticker: Ticker) => {
      const pulse = 1 + Math.sin(ticker.lastTime / 320) * 0.06;
      for (const player of players) {
        const node = tokens.get(player.id);
        if (!node) continue;
        const isTurn =
          player.seat === turn.currentSeat &&
          player.status === 'active' &&
          turn.phase !== 'turn_over';
        node.scale.set(isTurn ? pulse : 1);
      }
      if (opts.onFps && ticker.FPS !== 0) opts.onFps(Math.round(ticker.FPS));
    });
  } else if (opts.onFps) {
    opts.onFps(0);
  }

  opts.onReady?.();

  return {
    setBoard(next) {
      spaces = next;
      layout();
    },
    setTokens(next) {
      players = next;
      layout();
    },
    setTurn(next) {
      turn = next;
      layout();
    },
    async destroy() {
      window.removeEventListener('resize', onResize);
      await app.destroy(true, { children: true });
    },
  };
}
