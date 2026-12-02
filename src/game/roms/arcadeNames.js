// Nomes "amigáveis" que alguns packs dão aos romsets da Neo Geo (ex.: «metalslug1.zip») -> nome original do romset
// (ex.: «mslug.zip»), que é o que o FBNeo e o MAME procuram. Os ficheiros lá dentro são os mesmos: só o nome do .zip muda.
// Só nomes de jogos (factos), sem dados dos romsets.
const NEO_ALIAS = {
  '2020superbaseball': '2020bb', '3countbout': '3countb', aggressorsofdarkkombat: 'aodk', alphamission2: 'alpham2', androdunos: 'androdun',
  artoffighting1: 'aof', artoffighting2: 'aof2', artoffighting3: 'aof3', artoffighting: 'aof', bakatonosmahjong: 'bakatono',
  baseballstars2: 'bstars2', baseballstarsprofessional: 'bstars', battleflipshot: 'flipshot', blazingstar: 'blazstar', bluesjourney: 'bjourney',
  breakersrevenge: 'breakrev', burningfight: 'burningf', captaintomaday: 'ctomaday', crossedswords: 'crsword', cthd2003superplus: 'ct2k3sp',
  doubledragon: 'doubledr', fatalfury1: 'fatfury1', fatalfury: 'fatfury1', fatalfury2: 'fatfury2', fatalfury3: 'fatfury3', fatalfuryspecial: 'fatfursp',
  fightfever: 'fightfev', footballfrenzy: 'fbfrenzy', galaxyfight: 'galaxyfg', ghostpilots: 'gpilots', goalgoalgoal: 'goalx3',
  jyanshindensetsu: 'janshin', kabukiklash: 'kabukikl', karnovsrevenge: 'karnovr', kingofgladiator: 'kog', kingofthemonsters1: 'kotm',
  kingofthemonsters: 'kotm', kingofthemonsters2: 'kotm2', kizunaencounter: 'kizuna', kof10thextraplus: 'kf10thep', kof10thunique: 'kf2k5uni',
  kof2001plus: 'kf2k1pls', kof2002magicplus: 'kf2k2mp', kof2002magicplus2: 'kf2k2mp2', kof2002plus: 'kf2k2pls', kof2002pluss2: 'kf2k2pla',
  kof97plus: 'kof97pls', kofspecial2004: 'kof2k4se', kofspecial2004plus: 'kf2k4pls', lansquenet2004: 'lans2004', lastresort: 'lresort',
  leaguebowling: 'lbowling', legendofsuccessjoe: 'legendos', magicaldrop2: 'magdrop2', magicaldrop3: 'magdrop3', magicianlord: 'maglord',
  mahjongkyoretsuden: 'mahretsu', marukosdeluxequiz: 'marukodq', metalslug1: 'mslug', metalslug: 'mslug', metalslug2: 'mslug2', metalslug3: 'mslug3',
  metalslug4: 'mslug4', metalslug4plus: 'ms4plus', metalslug5: 'mslug5', metalslug5plus: 'ms5plus', metalslugx: 'mslugx', minnasanookagesa: 'minasan',
  moneyidolexchanger: 'miexchng', mutationnation: 'mutnat', neobomberman: 'neobombe', neodriftout: 'neodrift', neogeocup98: 'neocup98',
  neomrdo: 'neomrdo', neoturfmasters: 'turfmast', nightmareinthedark: 'nitd', ninjacombat: 'ncombat', ninjacommando: 'ncommand',
  ninjamasters: 'ninjamas', panicbomber: 'panicbom', pleasuregoal: 'pgoal', pochinyaa: 'pnyaa', popnbounce: 'popbounc',
  powerinstinctmatrimelee: 'matrim', powerspikes2: 'pspikes2', prehistoricisle2: 'preisle2', puzzlebobble1: 'pbobblen', puzzlebobble: 'pbobblen',
  puzzlebobble2: 'pbobbl2n', puzzled: 'joyjoy', puzzledepon: 'puzzledp', puzzledeponr: 'puzzldpr', quizdaisousasen1: 'quizdais',
  quizdaisousasen2: 'quizdai2', quizkingoffighters: 'quizkof', rageofthedragons: 'rotd', ragnagard: 'ragnagrd', realboutfatalfury1: 'rbff1',
  realboutfatalfury: 'rbff1', realboutfatalfury2: 'rbff2', realboutfatalfuryspecial: 'rbffspec', ridinghero: 'ridhero',
  samuraishodown1: 'samsho', samuraishodown: 'samsho', samuraishodown2: 'samsho2', samuraishodown3: 'samsho3', samuraishodown4: 'samsho4',
  samuraishodown5: 'samsho5', samuraishodown5special: 'samsh5sp', savagereign: 'savagere', sengoku1: 'sengoku', shocktroopers1: 'shocktro',
  shocktroopers: 'shocktro', shocktroopers2: 'shocktr2', snkvscapcom: 'svc', snkvscapcomplus: 'svcplus', snkvscapcompluss2: 'svcplusa',
  snkvscapcomsuperplus: 'svcsplus', soccerbrawl: 'socbrawl', sonicwings2: 'sonicwi2', sonicwings3: 'sonicwi3', spinmaster: 'spinmast',
  stakeswinner1: 'stakwin', stakeswinner: 'stakwin', stakeswinner2: 'stakwin2', streethoop: 'strhoop', strikers1945plus: 's1945p',
  superdodgeball: 'sdodgeb', supersidekicks1: 'ssideki', supersidekicks: 'ssideki', supersidekicks2: 'ssideki2', supersidekicks3: 'ssideki3',
  syouginotatsujin: 'moshougi', tecmoworldsoccer96: 'twsoc96', thelastblade1: 'lastblad', thelastblade: 'lastblad', thelastblade2: 'lastbld2',
  thesuperspy: 'superspy', thrashrally: 'trally', tophunter: 'tophuntr', topplayersgolf: 'tpgolf', twinklestarsprites: 'twinspri',
  viewpoint: 'viewpoin', voltagefightergowcaizer: 'gowcaizr', wakuwaku7: 'wakuwak7', windjammers: 'wjammers', worldheroes1: 'wh1',
  worldheroes: 'wh1', worldheroes2: 'wh2', worldheroes2jet: 'wh2j', worldheroesperfect: 'whp',
};
// jogo pai dos clones/versões alteradas (num romset "split" o clone só traz o que muda e precisa do pai ao lado)
export const ARCADE_PARENT = {
  ms4plus: 'mslug4', ms5plus: 'mslug5', kf2k1pls: 'kof2001', kf2k2mp: 'kof2002', kf2k2mp2: 'kof2002', kf2k2pls: 'kof2002', kf2k2pla: 'kof2002',
  kof10th: 'kof2002', kf10thep: 'kof2002', kf2k5uni: 'kof2002', kof2k4se: 'kof2002', kf2k4pls: 'kof2002', kof97pls: 'kof97',
  svcplus: 'svc', svcplusa: 'svc', svcsplus: 'svc', cthd2003: 'kof2001', ct2k3sp: 'kof2001', lans2004: 'shocktr2', puzzldpr: 'puzzledp',
  wh2j: 'wh2', kof96ep: 'kof96', mslug3h: 'mslug3', mslug4h: 'mslug4', mslug5h: 'mslug5', kof98a: 'kof98', kof98k: 'kof98', kof98h: 'kof98',
};
const key = (name) => String(name || '').toLowerCase().replace(/\.zip$/, '').replace(/[^a-z0-9]/g, '');
/** nome original do romset (sem .zip) para um nome amigável conhecido, ou null */
export const romsetAlias = (fileName) => NEO_ALIAS[key(fileName)] || null;
/** nome do romset que os motores vão procurar (o original, se o .zip tiver um nome amigável conhecido) */
export const romsetBase = (fileName) => romsetAlias(fileName) || String(fileName || '').toLowerCase().replace(/\.zip$/, '');
