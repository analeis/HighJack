/**
 * Game actions: client-intended state transitions.
 *
 * An action is a *request*; it never mutates anything by itself. The
 * authoritative engine validates the action against current state and, if
 * valid, performs exactly one transition and emits events.
 *
 * Actions deliberately do NOT carry a player id: the server derives the
 * acting player from the authenticated connection, so a client cannot
 * spoof another player.
 */

export const ACTION_TYPES = [
  'player_join',
  'player_leave',
  'player_ready',
  'player_profile',
  'configure_match',
  'game_start',
  'roll_dice',
  'buy_property',
  'decline_buy',
  'end_turn',
] as const;

export type ActionType = (typeof ACTION_TYPES)[number];

interface ActionBase {
  readonly type: ActionType;
}

export interface PlayerJoinAction extends ActionBase {
  readonly type: 'player_join';
  /** Requested display name, 1..32 characters after trimming. Server may sanitize. */
  readonly displayName: string;
}

export interface PlayerLeaveAction extends ActionBase {
  readonly type: 'player_leave';
}

export interface PlayerReadyAction extends ActionBase {
  readonly type: 'player_ready';
  readonly ready: boolean;
}

/**
 * Change your own lobby identity: display name, allowlisted icon and color.
 * Each member edits only their own.
 */
export interface PlayerProfileAction extends ActionBase {
  readonly type: 'player_profile';
  readonly name: string;
  readonly icon: string;
  readonly color: string;
}

/**
 * Replace the table's rules while still in the lobby. Host only; the server
 * revalidates the whole config and clears every ready flag.
 */
export interface ConfigureMatchAction extends ActionBase {
  readonly type: 'configure_match';
  readonly config: unknown;
}

export interface GameStartAction extends ActionBase {
  readonly type: 'game_start';
}

/**
 * Board-loop actions carry no payload: the authoritative turn state
 * already identifies the roller, the space, and the decision.
 */
export interface RollDiceAction extends ActionBase {
  readonly type: 'roll_dice';
}

export interface BuyPropertyAction extends ActionBase {
  readonly type: 'buy_property';
}

export interface DeclineBuyAction extends ActionBase {
  readonly type: 'decline_buy';
}

export interface EndTurnAction extends ActionBase {
  readonly type: 'end_turn';
}

export type GameAction =
  | PlayerJoinAction
  | PlayerLeaveAction
  | PlayerReadyAction
  | PlayerProfileAction
  | ConfigureMatchAction
  | GameStartAction
  | RollDiceAction
  | BuyPropertyAction
  | DeclineBuyAction
  | EndTurnAction;

// ---- runtime guards --------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isPlayerJoinAction(value: unknown): value is PlayerJoinAction {
  if (!isRecord(value)) return false;
  if (value['type'] !== 'player_join') return false;
  if (typeof value['displayName'] !== 'string') return false;
  return true;
}

export function isPlayerLeaveAction(value: unknown): value is PlayerLeaveAction {
  return isRecord(value) && value['type'] === 'player_leave';
}

export function isPlayerReadyAction(value: unknown): value is PlayerReadyAction {
  if (!isRecord(value)) return false;
  return value['type'] === 'player_ready' && typeof value['ready'] === 'boolean';
}

export function isPlayerProfileAction(value: unknown): value is PlayerProfileAction {
  if (!isRecord(value)) return false;
  return (
    value['type'] === 'player_profile' &&
    typeof value['name'] === 'string' &&
    typeof value['icon'] === 'string' &&
    typeof value['color'] === 'string'
  );
}

export function isConfigureMatchAction(value: unknown): value is ConfigureMatchAction {
  return isRecord(value) && value['type'] === 'configure_match' && isRecord(value['config']);
}

export function isGameStartAction(value: unknown): value is GameStartAction {
  return isRecord(value) && value['type'] === 'game_start';
}

export function isRollDiceAction(value: unknown): value is RollDiceAction {
  return isRecord(value) && value['type'] === 'roll_dice';
}

export function isBuyPropertyAction(value: unknown): value is BuyPropertyAction {
  return isRecord(value) && value['type'] === 'buy_property';
}

export function isDeclineBuyAction(value: unknown): value is DeclineBuyAction {
  return isRecord(value) && value['type'] === 'decline_buy';
}

export function isEndTurnAction(value: unknown): value is EndTurnAction {
  return isRecord(value) && value['type'] === 'end_turn';
}

export function isGameAction(value: unknown): value is GameAction {
  if (!isRecord(value)) return false;
  switch (value['type']) {
    case 'player_join':
      return isPlayerJoinAction(value);
    case 'player_leave':
      return isPlayerLeaveAction(value);
    case 'player_ready':
      return isPlayerReadyAction(value);
    case 'game_start':
      return isGameStartAction(value);
    case 'roll_dice':
      return isRollDiceAction(value);
    case 'buy_property':
      return isBuyPropertyAction(value);
    case 'decline_buy':
      return isDeclineBuyAction(value);
    case 'end_turn':
      return isEndTurnAction(value);
    default:
      return false;
  }
}
