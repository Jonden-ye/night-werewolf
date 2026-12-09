import type { RoleKey } from './api';

const ART = '/assets/werewolf';

export const ROLE_ART: Record<RoleKey, string> = {
  wolf: `${ART}/roles/werewolf.webp`,
  villager: `${ART}/roles/villager.webp`,
  seer: `${ART}/roles/seer.webp`,
  witch: `${ART}/roles/witch.webp`,
  hunter: `${ART}/roles/hunter.webp`,
  idiot: `${ART}/roles/idiot.webp`,
  guard: `${ART}/roles/guard.webp`,
};

export const CARD_BACK = `${ART}/cards/card-back.webp`;
export const ENDING_ART = {
  good: `${ART}/endings/good-win.webp`,
  wolf: `${ART}/endings/wolf-win.webp`,
};
