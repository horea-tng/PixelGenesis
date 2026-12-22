// Animal text (phase 3): UI strings, species names and subspecies name parts, English and Romanian.
// Romanian species carry a grammatical gender so subspecies adjectives agree ("Vulpe pitică").

const strings = {
  en: {
    'tool.spawn_animal': 'Animal', 'tool.spawn_animal.desc': 'Place one animal of the species picked below',
    'tool.spawn_group': 'Herd', 'tool.spawn_group.desc': 'Place a herd, pack, colony or pair of the species picked below',
    'tool.phylogeny': 'Tree of life', 'tool.phylogeny.desc': 'Every species and subspecies, living and extinct',
    'pick.species': 'Species',
    'event.animalsSpawned': 'Placed {n}: {species}.', 'event.newSubspecies': 'A new subspecies appeared: {name}.',
    'event.subExtinct': 'The {name} died out.', 'event.extinction': 'The last {species} is gone: the species is extinct.',
    'event.dogTamed': '{who} raised a wolf pup: the first dog of the band.', 'event.petDied': '{who} lost a dog.',
    'animal.sex.F': 'female', 'animal.sex.M': 'male', 'animal.age': '{n} years', 'animal.ageMonths': '{n} months',
    'animal.tab.overview': 'Overview', 'animal.tab.genome': 'Genes',
    'animal.subspecies': 'Subspecies', 'animal.weight': 'Weight', 'animal.state': 'Doing', 'animal.reserve': 'Fed', 'animal.thirst': 'Water',
    'animal.group': 'Group', 'animal.groupOf': '{n} together', 'animal.alone': 'alone', 'animal.leader': 'leads the group',
    'animal.pregnant': '{n} young, born in {d} days', 'animal.owner': 'Dog of', 'animal.tame': 'Used to people',
    'animal.ageLabel': 'Age (years)', 'animal.kills': 'Kills', 'animal.comfort': 'Comfortable', 'animal.comfortRange': '{lo} to {hi} C', 'animal.genomeNote': 'Two alleles per gene, one from each parent. The bar shows the expressed value; the middle is the species norm.',
    'animal.dead': 'died of {cause}',
    'phylo.title': 'Tree of life', 'phylo.empty': 'No animals yet.', 'phylo.pop': '{n} alive', 'phylo.extinct': 'extinct in year {year}', 'phylo.since': 'since year {year}', 'phylo.from': 'from {name}',
    'subname.fmt': '{prefix} {species}', 'subname.home': '{name} of the {biome}',
    'log.hunted': 'Brought home game from a hunt.',
  },
  ro: {
    'tool.spawn_animal': 'Animal', 'tool.spawn_animal.desc': 'Pune un animal din specia aleasă dedesubt',
    'tool.spawn_group': 'Turmă', 'tool.spawn_group.desc': 'Pune o turmă, haită, colonie sau pereche din specia aleasă dedesubt',
    'tool.phylogeny': 'Arborele vieții', 'tool.phylogeny.desc': 'Toate speciile și subspeciile, vii și dispărute',
    'pick.species': 'Specie',
    'event.animalsSpawned': 'Au fost puși {n}: {species}.', 'event.newSubspecies': 'A apărut o subspecie nouă: {name}.',
    'event.subExtinct': 'Subspecia {name} a dispărut.', 'event.extinction': 'Ultimul exemplar a murit: specia {species} a dispărut.',
    'event.dogTamed': '{who} a crescut un pui de lup: primul câine al cetei.', 'event.petDied': '{who} și-a pierdut câinele.',
    'animal.sex.F': 'femelă', 'animal.sex.M': 'mascul', 'animal.age': '{n} ani', 'animal.ageMonths': '{n} luni',
    'animal.tab.overview': 'Pe scurt', 'animal.tab.genome': 'Gene',
    'animal.subspecies': 'Subspecie', 'animal.weight': 'Greutate', 'animal.state': 'Face', 'animal.reserve': 'Sătul', 'animal.thirst': 'Apă',
    'animal.group': 'Grup', 'animal.groupOf': '{n} împreună', 'animal.alone': 'singur', 'animal.leader': 'conduce grupul',
    'animal.pregnant': '{n} pui, se nasc în {d} zile', 'animal.owner': 'Câinele lui', 'animal.tame': 'Obișnuit cu oamenii',
    'animal.ageLabel': 'Vârsta (ani)', 'animal.kills': 'Prăzi ucise', 'animal.comfort': 'Se simte bine', 'animal.comfortRange': 'între {lo} și {hi} C', 'animal.genomeNote': 'Două alele pentru fiecare genă, câte una de la fiecare părinte. Bara arată valoarea exprimată; mijlocul e norma speciei.',
    'animal.dead': 'a murit de {cause}',
    'phylo.title': 'Arborele vieții', 'phylo.empty': 'Încă nu sunt animale.', 'phylo.pop': '{n} în viață', 'phylo.extinct': 'dispărută în anul {year}', 'phylo.since': 'din anul {year}', 'phylo.from': 'din {name}',
    'subname.fmt': '{species} {prefix}', 'subname.home': '{name} din {biome}',
    'log.hunted': 'A adus vânat acasă.',
  },
};

const causes = {
  en: { old_age: 'old age', starvation: 'starvation', thirst: 'thirst', predator: 'a predator', hunted: 'hunters', exposure: 'exposure', fire: 'fire', drowned: 'drowning', cold: 'cold', heat: 'heat', fight: 'a fight' },
  ro: { old_age: 'bătrânețe', starvation: 'foame', thirst: 'sete', predator: 'un prădător', hunted: 'vânători', exposure: 'intemperii', fire: 'foc', drowned: 'înec', cold: 'frig', heat: 'căldură', fight: 'o luptă' },
};
for (const l of ['en', 'ro']) for (const [k, v] of Object.entries(causes[l])) strings[l][`acause.${k}`] = v;

const states = {
  en: { idle: 'Standing', walk: 'Wandering', graze: 'Grazing', follow: 'Following', drink: 'Going to water', flee: 'Fleeing', hide: 'Hiding in the burrow', hunt: 'Hunting', eat: 'Eating', rest: 'Resting', hibernate: 'Hibernating' },
  ro: { idle: 'Stă', walk: 'Hoinărește', graze: 'Pasc', follow: 'Merge după ceilalți', drink: 'Merge la apă', flee: 'Fuge', hide: 'Ascuns în vizuină', hunt: 'Vânează', eat: 'Mănâncă', rest: 'Se odihnește', hibernate: 'Hibernează' },
};
for (const l of ['en', 'ro']) for (const [k, v] of Object.entries(states[l])) strings[l][`astate.${k}`] = v;

const loci = {
  en: { size: 'Size', speed: 'Speed', fur: 'Fur', heat: 'Heat tolerance', litter: 'Litter size', bold: 'Boldness', hue: 'Coat colour' },
  ro: { size: 'Talie', speed: 'Iuțeală', fur: 'Blană', heat: 'Rezistență la căldură', litter: 'Pui pe fătare', bold: 'Îndrăzneală', hue: 'Culoarea blănii' },
};
for (const l of ['en', 'ro']) for (const [k, v] of Object.entries(loci[l])) strings[l][`locus.${k}`] = v;

// species: Romanian with gender (m or f) for the subspecies adjective
export const SPECIES_RO = {
  rabbit: ['Iepure de vizuină', 'm'], hare: ['Iepure de câmp', 'm'], deer: ['Cerb', 'm'], elk: ['Elan', 'm'], reindeer: ['Ren', 'm'], sheep: ['Oaie sălbatică', 'f'],
  goat: ['Capră sălbatică', 'f'], aurochs: ['Bour', 'm'], horse: ['Cal sălbatic', 'm'], boar: ['Mistreț', 'm'], wolf: ['Lup', 'm'], dog: ['Câine', 'm'],
  fox: ['Vulpe', 'f'], bear: ['Urs', 'm'], lion: ['Leu', 'm'], rat: ['Șobolan', 'm'],
};
export const SPECIES_EN = { aurochs: 'Aurochs', elk: 'Elk' };
// subspecies prefixes: English adjective; Romanian [masculine, feminine]
export const PREFIX = {
  en: { dwarf: 'Dwarf', great: 'Great', stout: 'Stout', swift: 'Swift', bare: 'Bare', frost: 'Frost', shade: 'Shade', dune: 'Dune', lone: 'Lone', teeming: 'Teeming', shy: 'Shy', bold: 'Bold', pale: 'Pale', dark: 'Dark' },
  ro: { dwarf: ['pitic', 'pitică'], great: ['uriaș', 'uriașă'], stout: ['greoi', 'greoaie'], swift: ['iute', 'iute'], bare: ['cu blană rară', 'cu blană rară'], frost: ['de ger', 'de ger'], shade: ['de umbră', 'de umbră'], dune: ['de dune', 'de dune'], lone: ['singuratic', 'singuratică'], teeming: ['prolific', 'prolifică'], shy: ['sfios', 'sfioasă'], bold: ['îndrăzneț', 'îndrăzneață'], pale: ['palid', 'palidă'], dark: ['negru', 'neagră'] },
};

export const ANIMAL_STRINGS = strings;
