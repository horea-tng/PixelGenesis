// Strings for items, the inventory and the smiths (src/items.js, src/inspector_items.js), merged into i18n.js.
const en = {
  'ptab.gear': 'Inventory', 'item.of': '{mat} {type}', 'slot.weapon': 'Weapon', 'slot.shield': 'Shield', 'slot.helmet': 'Head', 'slot.armor': 'Armour', 'slot.boots': 'Feet', 'slot.ring': 'Ring', 'slot.amulet': 'Neck or pocket', 'slot.tool': 'Tool',
  'item.empty': 'empty', 'item.nothing': 'Owns nothing yet. Tools and arms come from their own hands or from the town smith.',
  'iname.word': '{w}', 'iname.oath': "{who}'s Oath", 'iname.pride': "{who}'s Pride", 'iname.star': 'Star of {w}', 'iname.bane': 'Bane of {w}',
  'item.quality': 'Quality', 'item.attack': 'Attack', 'item.guard': 'Stops', 'item.guardOf': '{n}% of a blow', 'item.work': 'Work', 'item.workOf': '{n}% better than with a plain stone tool', 'item.reach': 'Reach', 'item.tiles': '{n} tiles', 'item.wear': 'Condition', 'item.mods': 'Special',
  'item.maker': 'Made by', 'item.town': 'Made in', 'item.date': 'Made on', 'item.kills': 'Kills', 'item.before': 'Earlier owners', 'item.unknown': 'unknown hands',
  'gear.attack': 'Attack', 'gear.guard': 'Defence: share of a blow stopped', 'gear.reach': 'Reach in tiles', 'gear.pace': 'Walking speed with this gear', 'gear.kills': 'Kills, animals included',
  'gear.bag': 'Bag', 'gear.foodOf': '{n} kcal', 'gear.bagEmpty': 'The bag is empty.', 'gear.home': 'Home', 'gear.noHome': 'no home yet',
  'load.log': 'firewood', 'load.plank': 'building timber',
  'task.forge': 'working at the forge', 'task.patrol': 'on guard',
  'log.slew': 'Killed {who} in battle: {item}.', 'log.slew_bare': 'Killed {who} in battle with bare hands.',
  'log.made_legend': 'Made a masterpiece: {item}.', 'log.named_weapon': 'The weapon has earned a name: {item}.', 'log.looted': 'Took from {who}: {item}.', 'log.inherited': 'Inherited from {who}: {item}.',
  'person.beforeWorld': 'before the world began', 'sex.Fc': 'Girl', 'sex.Mc': 'Boy',
  'event.legend': 'A legend is born: {item}, in the hands of {who}.',
};
const ro = {
  'ptab.gear': 'Inventar', 'item.of': '{type} {mat}', 'slot.weapon': 'Armă', 'slot.shield': 'Scut', 'slot.helmet': 'Pe cap', 'slot.armor': 'Armură', 'slot.boots': 'În picioare', 'slot.ring': 'Inel', 'slot.amulet': 'La gât sau în buzunar', 'slot.tool': 'Unealtă',
  'item.empty': 'gol', 'item.nothing': 'Încă nu are nimic. Uneltele și armele și le face singur sau le primește de la fierarul orașului.',
  'iname.word': '{w}', 'iname.oath': 'Jurământul lui {who}', 'iname.pride': 'Mândria lui {who}', 'iname.star': 'Steaua din {w}', 'iname.bane': 'Spaima din {w}',
  'item.quality': 'Calitate', 'item.attack': 'Atac', 'item.guard': 'Oprește', 'item.guardOf': '{n}% dintr-o lovitură', 'item.work': 'La muncă', 'item.workOf': 'cu {n}% mai bună decât una simplă de piatră', 'item.reach': 'Bate până la', 'item.tiles': '{n} pătrățele', 'item.wear': 'Stare', 'item.mods': 'Special',
  'item.maker': 'Făcut de', 'item.town': 'Făcut în', 'item.date': 'Făcut pe', 'item.kills': 'Ucideri', 'item.before': 'Foști stăpâni', 'item.unknown': 'mâini necunoscute',
  'gear.attack': 'Atac', 'gear.guard': 'Apărare: cât oprește dintr-o lovitură', 'gear.reach': 'Bătaia armei, în pătrățele', 'gear.pace': 'Viteza de mers cu echipamentul ăsta', 'gear.kills': 'Ucideri, cu tot cu animale',
  'gear.bag': 'Rucsac', 'gear.foodOf': '{n} kcal', 'gear.bagEmpty': 'Rucsacul e gol.', 'gear.home': 'Acasă', 'gear.noHome': 'încă nu are casă',
  'load.log': 'lemne de foc', 'load.plank': 'scânduri',
  'task.forge': 'lucrează la fierărie', 'task.patrol': 'stă de pază',
  'log.slew': 'L-a ucis în luptă pe {who}: {item}.', 'log.slew_bare': 'L-a ucis în luptă pe {who} cu mâinile goale.',
  'log.made_legend': 'A făcut o capodoperă: {item}.', 'log.named_weapon': 'Arma și-a câștigat un nume: {item}.', 'log.looted': 'I-a luat lui {who}: {item}.', 'log.inherited': 'A moștenit de la {who}: {item}.',
  'person.beforeWorld': 'înainte de începutul lumii', 'sex.Fc': 'Fată', 'sex.Mc': 'Băiat',
  'event.legend': 'S-a născut o legendă: {item}, în mâinile lui {who}.',
};
export const ITEM_STRINGS = { en, ro };
export const ITEM_NAMES = {
  en: {
    item: {
      club: 'club', battle_axe: 'battle axe', spear: 'spear', bow: 'bow', sword: 'sword', mace: 'mace', halberd: 'halberd', crossbow: 'crossbow', musket: 'musket', pistol: 'pistol', rifle: 'rifle', assault_rifle: 'assault rifle', machine_gun: 'machine gun', shield: 'shield',
      cap: 'fur cap', helmet: 'helmet', great_helm: 'great helm', shako: 'shako', steel_helmet: 'steel helmet', leather_armor: 'leather armour', cuirass: 'cuirass', mail: 'mail shirt', plate: 'plate armour', uniform: 'uniform', vest: 'bulletproof vest',
      boots: 'boots', ring: 'ring', amulet: 'amulet', watch: 'pocket watch', phone: 'phone', knife: 'knife', sickle: 'sickle', axe: 'axe', pick: 'pick', hoe: 'hoe', hammer: 'hammer', rod: 'fishing rod', satchel: 'herb satchel', toy: 'toy horse',
    },
    mat: { wood: 'wooden', bone: 'bone', stone: 'stone', leather: 'leather', cloth: 'cloth', obsidian: 'obsidian', copper: 'copper', bronze: 'bronze', iron: 'iron', steel: 'steel', silver: 'silver', gold: 'gold', gems: 'jewelled', mythril: 'mythril', adamantine: 'adamantine' },
    quality: { crude: 'Crude', normal: 'Ordinary', fine: 'Fine', masterwork: 'Masterwork', legendary: 'Legendary' },
    mod: { sharp: 'Sharp edge (+15% power)', strong: 'Hits hard (+15% power)', balanced: 'Well balanced (hits more often)', flaming: 'Burning blade (+25% power)', thick: 'Thick (+15% protection)', light: 'Light (walks faster)', sturdy: 'Sturdy (lasts twice as long)', blessed: 'Blessed (stops another 5% of a blow)' },
    job: { smith: 'Smith', guard: 'Guard', merchant: 'Merchant', priest: 'Priest', teacher: 'Teacher', clerk: 'Office worker', artisan: 'Craftsman', worker: 'Factory worker', mayor: 'Mayor', policeman: 'Police officer', doctor: 'Doctor', forester: 'Forester', mechanic: 'Mechanic', shopkeeper: 'Shopkeeper' },
  },
  ro: {
    item: {
      club: 'bâtă', battle_axe: 'secure de luptă', spear: 'suliță', bow: 'arc', sword: 'sabie', mace: 'buzdugan', halberd: 'halebardă', crossbow: 'arbaletă', musket: 'muschetă', pistol: 'pistol', rifle: 'pușcă', assault_rifle: 'pușcă de asalt', machine_gun: 'mitralieră', shield: 'scut',
      cap: 'căciulă de blană', helmet: 'coif', great_helm: 'coif de cavaler', shako: 'chipiu', steel_helmet: 'cască de oțel', leather_armor: 'armură de piele', cuirass: 'platoșă', mail: 'cămașă de zale', plate: 'armură de cavaler', uniform: 'uniformă', vest: 'vestă antiglonț',
      boots: 'cizme', ring: 'inel', amulet: 'amuletă', watch: 'ceas de buzunar', phone: 'telefon', knife: 'cuțit', sickle: 'seceră', axe: 'topor', pick: 'târnăcop', hoe: 'sapă', hammer: 'ciocan', rod: 'undiță', satchel: 'traistă cu leacuri', toy: 'căluț de jucărie',
    },
    mat: { wood: 'de lemn', bone: 'de os', stone: 'de piatră', leather: 'de piele', cloth: 'de pânză', obsidian: 'de obsidian', copper: 'de cupru', bronze: 'de bronz', iron: 'de fier', steel: 'de oțel', silver: 'de argint', gold: 'de aur', gems: 'cu nestemate', mythril: 'de mithril', adamantine: 'de adamant' },
    quality: { crude: 'Grosolană', normal: 'Obișnuită', fine: 'Bună', masterwork: 'Capodoperă', legendary: 'Legendară' },
    mod: { sharp: 'Tăiș ascuțit (+15% putere)', strong: 'Lovește tare (+15% putere)', balanced: 'Bine echilibrat (nimerește mai des)', flaming: 'Lamă de foc (+25% putere)', thick: 'Gros (+15% protecție)', light: 'Ușor (merge mai repede)', sturdy: 'Trainic (ține de două ori mai mult)', blessed: 'Binecuvântat (oprește încă 5% dintr-o lovitură)' },
    job: { smith: 'Fierar', guard: 'Străjer', merchant: 'Negustor', priest: 'Preot', teacher: 'Profesor', clerk: 'Funcționar', artisan: 'Meșteșugar', worker: 'Muncitor', mayor: 'Primar', policeman: 'Polițist', doctor: 'Medic', forester: 'Forestier', mechanic: 'Mecanic', shopkeeper: 'Vânzător' },
  },
};
