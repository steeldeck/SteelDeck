// CAMPO RÁPIDO: fichas de emergência num ecrã. Textos escritos a partir das fontes indicadas em cada ficha
// (lidas em dezembro de 2026). Não mudar números sem abrir a fonte. {n} = número de emergência do país.
export const FICHAS = [
  {
    id: 'hemorragia', titulo: 'Hemorragia grave', sos: true,
    quando: 'Sangue a jorrar, a fazer poça ou a encharcar a roupa.',
    passos: [
      'Liga {n} em alta voz.',
      'Carrega com força em cima da ferida, com um pano limpo, sem parar.',
      'Se a ferida for funda, enche-a com o pano e continua a carregar.',
      'Quando o sangue parar, aperta uma ligadura por cima do pano.',
      'Braço ou perna que não para com a pressão: torniquete 5 a 7 cm acima da ferida, nunca sobre uma articulação.',
      'Aperta o torniquete até o sangue parar. Vai doer.',
      'Escreve a hora. Se ainda sangrar, põe um segundo acima do primeiro.',
    ],
    nunca: ['Não alivies nem tires o torniquete. Só um profissional de saúde o faz.'],
    fontes: [
      { nome: 'Resuscitation Council UK, First Aid Guidelines', ano: '2025', url: 'https://www.resus.org.uk/library/2025-resuscitation-guidelines/first-aid-guidelines' },
      { nome: 'INEM, Emergências de Trauma', ano: '2024', url: 'https://prociv.azores.gov.pt/fotos/documentos/1716974463.pdf' },
    ],
  },
  {
    id: 'rcp', titulo: 'RCP (adulto)', sos: true,
    quando: 'Adulto que não reage e não respira normalmente. Suspiros lentos e ruidosos não são respirar.',
    passos: [
      'Vê se o local é seguro. Abana os ombros e pergunta alto: "Está a ouvir-me?"',
      'Não reage: liga {n} em alta voz.',
      'Deita-o de costas e inclina a cabeça para trás. Vê, ouve e sente se respira, até 10 segundos.',
      'Não respira normalmente: manda buscar um desfibrilhador (DAE) e começa já.',
      'Mãos no centro do peito, braços esticados. Comprime 5 a 6 cm, 100 a 120 vezes por minuto.',
      '30 compressões, depois 2 insuflações de 1 segundo. Sem treino ou proteção, faz só compressões, sem pausas.',
      'Se houver mais alguém, troquem a cada 2 minutos.',
    ],
    nunca: ['Não pares até chegar ajuda, a pessoa dar sinais de vida ou ficares exausto.'],
    nota: 'Em crianças os passos são outros: segue o que te disserem ao telefone.',
    fontes: [{ nome: 'INEM, Manual de Suporte Básico de Vida, versão 2.0', ano: '2026', url: 'https://prociv.azores.gov.pt/fotos/documentos/1774534509.pdf' }],
  },
  {
    id: 'hipotermia', titulo: 'Hipotermia', sos: true,
    quando: 'Apanhou frio e treme muito, fala arrastado, está descoordenado ou apático.',
    passos: [
      'Tira a pessoa do frio, do vento e da chuva.',
      'Tira-lhe a roupa molhada e seca-lhe a pele.',
      'Põe mantas ou uma esteira entre ela e o chão.',
      'Cobre-a com roupa seca e mantas. Tapa-lhe a cabeça.',
      'Se estiver acordada e engolir bem, dá-lhe uma bebida quente e doce, sem cafeína.',
      'Confusa, sonolenta ou a piorar: liga {n}.',
      'Não reage e não respira normalmente: passa à ficha RCP.',
    ],
    nunca: ['Não dês álcool: faz perder mais calor.'],
    fontes: [
      { nome: 'INEM, Emergências de Trauma', ano: '2024', url: 'https://prociv.azores.gov.pt/fotos/documentos/1716974463.pdf' },
      { nome: 'Resuscitation Council UK, First Aid Guidelines', ano: '2025', url: 'https://www.resus.org.uk/library/2025-resuscitation-guidelines/first-aid-guidelines' },
    ],
  },
  {
    id: 'agua', titulo: 'Água segura',
    quando: 'Não tens a certeza de que a água é potável.',
    passos: [
      'Se estiver turva, deixa assentar e filtra com um pano limpo ou um filtro de café.',
      'Ferve com bolhas fortes durante 1 minuto. Acima de 1000 m de altitude, 3 minutos.',
      'Deixa arrefecer e guarda num recipiente limpo com tampa.',
      'Não podes ferver? Lixívia simples, com 6% a 8,25% de hipoclorito de sódio no rótulo: 2 gotas por litro. Água turva ou muito fria: 4 gotas.',
      'Mexe e espera 30 minutos. Deve cheirar um pouco a cloro; se não cheirar, repete a dose e espera mais 15.',
    ],
    nunca: [
      'Não uses esta dose com lixívia de outra percentagem, nem lixívia com perfume ou detergente.',
      'Não bebas água com cheiro estranho, cor escura ou coisas a boiar. Ferver não tira químicos nem metais pesados.',
    ],
    fontes: [{ nome: 'EPA (EUA), Emergency Disinfection of Drinking Water', ano: 'consultado em 2026', url: 'https://www.epa.gov/ground-water-and-drinking-water/emergency-disinfection-drinking-water' }],
  },
  {
    id: 'abrigo', titulo: 'Abrigo com lona',
    quando: 'Vais ficar horas parado ao frio, à chuva ou ao vento.',
    passos: [
      'Escolhe chão plano e seco, onde caibas deitado. Olha para cima: sem ramos mortos nem pedras que possam cair.',
      'Evita linhas de água, fundos de vale e encostas com pedras soltas.',
      'Ata dois cantos da lona a duas árvores, à altura da cintura.',
      'Vira as costas do abrigo para o vento e prende o lado de trás ao chão com estacas.',
      'Tapa os lados com ramos ou com a mochila.',
      'Cobre o chão com folhas secas ou caruma: o chão rouba muito calor ao corpo.',
    ],
    nunca: ['Não acendas lume nem fogareiro dentro do abrigo: o monóxido de carbono mata sem cheiro.'],
    fontes: [
      { nome: 'Exército dos EUA, Survival FM 21-76, capítulo 5', ano: '1992', url: 'https://archive.org/details/Fm21-76SurvivalManual' },
      { nome: 'National Geographic, How to pick the best campsite', ano: 'consultado em 2026', url: 'https://www.nationalgeographic.com/adventure/article/how-to-pick-best-campsite' },
    ],
  },
  {
    id: 'bussola', titulo: 'Bússola e azimute',
    quando: 'Sabes onde estás no mapa e queres chegar a um ponto.',
    passos: [
      'Pousa a bússola no mapa, com a borda a ligar o sítio onde estás ao destino. A seta de marcha aponta para o destino.',
      'Roda o anel até as linhas dentro dele ficarem paralelas às do mapa, com o N para o topo do mapa.',
      'Segura a bússola direita, à frente do corpo.',
      'Roda o corpo todo até a agulha vermelha ficar dentro da seta do anel.',
      'Escolhe um ponto ao longe na direção da seta de marcha e caminha até lá. Repete.',
    ],
    nunca: ['Não mexas no anel a meio do caminho. Afasta telemóvel, ímanes e metal da bússola.'],
    nota: 'Desvio magnético em 2026: menos de 1° em Portugal continental, podes ignorar. Cerca de 3,5° para oeste na Madeira e 7° em São Miguel: vê a margem do mapa.',
    fontes: [
      { nome: 'Ordnance Survey, How to use a compass', ano: 'consultado em 2026', url: 'https://osmaps.com/discover/guides/beginners-guide-to-using-a-compass/' },
      { nome: 'British Geological Survey, modelo WMM2025', ano: '2026', url: 'https://geomag.bgs.ac.uk/data_service/models_compass/wmm_calc.html' },
    ],
  },
];
