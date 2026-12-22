// Strings for kingdoms, territory, armies and war (src/kingdoms.js), merged into i18n.js.
const en = {
  'event.kingdomFounded': 'The kingdom of {kingdom} is founded.',
  'event.warDeclared': '{a} declares war on {b}!',
  'event.peace': '{a} and {b} make peace.',
  'event.townCaptured': '{to} takes {town} from {from}.',
  'event.kingdomFell': 'The kingdom of {kingdom} is no more.',
  'log.drafted': 'Was called up to fight.', 'log.conquered': 'The town fell to {kingdom}.',
  'cause.battle': 'battle', 'person.soldier': 'Soldier of {kingdom}', 'town.kingdom': 'Kingdom',
};
const ro = {
  'event.kingdomFounded': 'Se întemeiază regatul {kingdom}.',
  'event.warDeclared': '{a} declară război regatului {b}!',
  'event.peace': '{a} și {b} fac pace.',
  'event.townCaptured': '{to} cucerește {town} de la {from}.',
  'event.kingdomFell': 'Regatul {kingdom} a pierit.',
  'log.drafted': 'A fost chemat la luptă.', 'log.conquered': 'Orașul a căzut în mâinile regatului {kingdom}.',
  'cause.battle': 'luptă', 'person.soldier': 'Soldat al regatului {kingdom}', 'town.kingdom': 'Regat',
};
export const WAR_STRINGS = { en, ro };
