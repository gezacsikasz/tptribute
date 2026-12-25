// Valuables: the standard pack. Content only, no rules, so expansions can add their own lists.
// size: 'pocket' items are carried on your person; 'cargo' items take room in the hold and can be lost at sea.
// v: what such a piece is claimed to be worth, in taels. from: where it is usually found. likes: where collectors pay extra.
(function (root) {
const ITEMS = [
  // porcelain (Jingdezhen)
  { k: 'bluebowl', cat: 'porcelain', name: 'Blue-and-white rice bowl', size: 'pocket', v: [500, 1400], from: ['jingdezhen', 'kanton'], likes: ['batavia', 'calcutta', 'colombo'] },
  { k: 'dragonvase', cat: 'porcelain', name: 'Imperial dragon vase', size: 'cargo', v: [5000, 16000], from: ['jingdezhen'], likes: ['calcutta', 'batavia', 'nagasaki'] },
  { k: 'famille', cat: 'porcelain', name: 'Famille-rose plate set', size: 'cargo', v: [1800, 5000], from: ['jingdezhen', 'kanton'], likes: ['calcutta', 'colombo', 'macao'] },
  { k: 'celadon', cat: 'porcelain', name: 'Celadon incense burner', size: 'pocket', v: [1200, 3500], from: ['jingdezhen', 'ningbo'], likes: ['nagasaki', 'calcutta'] },
  { k: 'eggshell', cat: 'porcelain', name: 'Eggshell tea cups', size: 'pocket', v: [700, 2000], from: ['jingdezhen'], likes: ['nagasaki', 'batavia'] },
  { k: 'fishbowl', cat: 'porcelain', name: 'Great fish bowl with carp', size: 'cargo', v: [2500, 7000], from: ['jingdezhen'], likes: ['manila', 'calcutta'] },
  // jade and painting (Canton, Ningbo, Amoy)
  { k: 'jadecicada', cat: 'jade', name: 'Jade cicada amulet', size: 'pocket', v: [600, 1800], from: ['kanton', 'amoy'], likes: ['batavia', 'malacka'] },
  { k: 'jadeseal', cat: 'jade', name: "A scholar's jade seal", size: 'pocket', v: [1500, 6000], from: ['kanton', 'ningbo'], likes: ['nagasaki', 'calcutta'] },
  { k: 'jadedisc', cat: 'jade', name: 'Ancient jade bi disc', size: 'pocket', v: [4000, 14000], from: ['kanton'], likes: ['calcutta', 'macao'] },
  { k: 'scroll', cat: 'painting', name: 'Landscape hanging scroll', size: 'pocket', v: [900, 4000], from: ['ningbo', 'kanton'], likes: ['nagasaki', 'macao'] },
  { k: 'songscroll', cat: 'painting', name: 'Song dynasty handscroll', size: 'pocket', v: [6000, 20000], from: ['ningbo'], likes: ['nagasaki', 'calcutta'] },
  { k: 'exportpaint', cat: 'painting', name: 'Hong merchant portrait in oils', size: 'pocket', v: [500, 1500], from: ['kanton', 'macao'], likes: ['calcutta', 'colombo'] },
  { k: 'screen', cat: 'lacquer', name: 'Coromandel lacquer screen', size: 'cargo', v: [3000, 9000], from: ['kanton', 'amoy'], likes: ['calcutta', 'batavia'] },
  { k: 'bronze', cat: 'bronze', name: 'Ritual bronze wine vessel', size: 'cargo', v: [3500, 12000], from: ['ningbo', 'kanton'], likes: ['nagasaki', 'calcutta'] },
  { k: 'snuff', cat: 'glass', name: 'Painted snuff bottle', size: 'pocket', v: [500, 1200], from: ['kanton', 'amoy'], likes: ['calcutta', 'manila'] },
  { k: 'ivoryball', cat: 'ivory', name: 'Carved ivory puzzle ball', size: 'pocket', v: [800, 2600], from: ['kanton'], likes: ['calcutta', 'colombo', 'batavia'] },
  // Japan
  { k: 'katana', cat: 'blade', name: 'Signed katana', size: 'pocket', v: [2500, 9000], from: ['nagasaki'], likes: ['kanton', 'batavia', 'calcutta'] },
  { k: 'inro', cat: 'lacquer', name: 'Gold lacquer inro', size: 'pocket', v: [900, 3000], from: ['nagasaki'], likes: ['kanton', 'calcutta'] },
  { k: 'netsuke', cat: 'ivory', name: 'Netsuke of a sleeping fox', size: 'pocket', v: [500, 1500], from: ['nagasaki'], likes: ['kanton', 'macao'] },
  { k: 'cabinet', cat: 'lacquer', name: 'Namban lacquer cabinet', size: 'cargo', v: [3000, 10000], from: ['nagasaki'], likes: ['macao', 'calcutta', 'colombo'] },
  { k: 'imari', cat: 'porcelain', name: 'Imari charger', size: 'cargo', v: [1500, 4500], from: ['nagasaki'], likes: ['batavia', 'calcutta'] },
  { k: 'armour', cat: 'armour', name: 'Suit of samurai armour', size: 'cargo', v: [5000, 15000], from: ['nagasaki'], likes: ['calcutta', 'kanton'] },
  // Philippines and the Spanish
  { k: 'santo', cat: 'ivory', name: 'Ivory santo from Manila', size: 'pocket', v: [1200, 4000], from: ['manila'], likes: ['macao', 'calicut'] },
  { k: 'pieces', cat: 'silver', name: 'Chest of pieces of eight, minted wrong', size: 'cargo', v: [1500, 5000], from: ['manila'], likes: ['kanton', 'amoy'] },
  { k: 'galleon', cat: 'silver', name: 'Silver altar set from a galleon', size: 'cargo', v: [3000, 9000], from: ['manila'], likes: ['macao', 'colombo'] },
  // Spice islands, Malacca, Java
  { k: 'kris', cat: 'blade', name: 'Kris with a gold hilt', size: 'pocket', v: [800, 3000], from: ['malacka', 'batavia', 'banda'], likes: ['calcutta', 'nagasaki'] },
  { k: 'nutmegbox', cat: 'silver', name: 'Silver nutmeg box of the Company', size: 'pocket', v: [600, 1800], from: ['banda', 'batavia'], likes: ['calcutta', 'kanton'] },
  { k: 'gamelan', cat: 'bronze', name: 'Bronze gamelan gong', size: 'cargo', v: [1500, 4000], from: ['batavia'], likes: ['nagasaki', 'kanton'] },
  { k: 'batik', cat: 'textile', name: 'Royal batik from the kraton', size: 'pocket', v: [500, 1600], from: ['batavia'], likes: ['calcutta', 'nagasaki'] },
  { k: 'pearls', cat: 'gem', name: 'String of Sulu pearls', size: 'pocket', v: [2000, 8000], from: ['banda', 'manila', 'malacka'], likes: ['kanton', 'calcutta'] },
  { k: 'birdparadise', cat: 'curio', name: 'Bird-of-paradise skins', size: 'pocket', v: [500, 1500], from: ['banda'], likes: ['kanton', 'calcutta', 'colombo'] },
  // India and Ceylon
  { k: 'miniature', cat: 'painting', name: 'Mughal miniature painting', size: 'pocket', v: [1200, 5000], from: ['calcutta'], likes: ['kanton', 'nagasaki', 'batavia'] },
  { k: 'shawl', cat: 'textile', name: 'Kashmir shawl', size: 'pocket', v: [600, 2200], from: ['calcutta', 'calicut'], likes: ['kanton', 'manila', 'nagasaki'] },
  { k: 'chintz', cat: 'textile', name: 'Painted chintz bedcover', size: 'cargo', v: [700, 2000], from: ['calicut', 'calcutta'], likes: ['batavia', 'nagasaki'] },
  { k: 'ivorychess', cat: 'ivory', name: 'Ivory chess set', size: 'cargo', v: [1500, 5000], from: ['calcutta'], likes: ['kanton', 'macao'] },
  { k: 'bronzegod', cat: 'bronze', name: 'Chola bronze dancing god', size: 'cargo', v: [4000, 14000], from: ['calicut', 'colombo'], likes: ['batavia', 'calcutta'] },
  { k: 'sapphire', cat: 'gem', name: 'Ceylon sapphire', size: 'pocket', v: [2500, 12000], from: ['colombo'], likes: ['kanton', 'calcutta', 'nagasaki'] },
  { k: 'moonstone', cat: 'gem', name: 'Moonstone necklace', size: 'pocket', v: [600, 1800], from: ['colombo'], likes: ['manila', 'kanton'] },
  { k: 'dagger', cat: 'blade', name: "Jewelled katar of a Rajah", size: 'pocket', v: [2000, 7000], from: ['calicut', 'calcutta'], likes: ['kanton', 'batavia'] },
  // Macao and the Europeans
  { k: 'clock', cat: 'clock', name: 'English automaton clock', size: 'cargo', v: [4000, 15000], from: ['macao', 'calcutta'], likes: ['kanton', 'nagasaki'] },
  { k: 'globe', cat: 'curio', name: "A navigator's brass globe", size: 'cargo', v: [800, 2500], from: ['macao', 'batavia'], likes: ['kanton', 'nagasaki'] },
  { k: 'bible', cat: 'book', name: 'Illuminated Jesuit book', size: 'pocket', v: [1000, 3500], from: ['macao'], likes: ['manila', 'calicut'] }
];
const api = { ITEMS };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TaipanItems = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
