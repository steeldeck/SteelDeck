import React, { useCallback, useState, useRef, useEffect } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import HotBar, { TABS, useVisibleTabs } from './HotBar';
import { useSettings } from './theme';
import { useCountry } from './geo/country';
import BootScreen from './boot/BootScreen';
import StatusBar from './pipboy/StatusBar';
import TabBar from './pipboy/TabBar';
import { IS_ARTIFACT } from '@/api/base44Client';
import DashboardTab from './tabs/DashboardTab';
import WarNewsTab from './tabs/WarNewsTab';
import NoticiasTab from './tabs/NoticiasTab';
import AlloyTab from './tabs/AlloyTab';
import MediaTab from './tabs/MediaTab';
import AlloyMiniBar from './alloy/AlloyMiniBar';
import EconomyTab from './tabs/EconomyTab';
import CyberTab from './tabs/CyberTab';
import StrikesTab from './tabs/StrikesTab';
import StrikeBanner from './notify/StrikeBanner';
import CatastropheTab from './tabs/CatastropheTab';
import WeatherTab from './tabs/WeatherTab';
import RadioTab from './tabs/RadioTab';
import MusicTab from './tabs/MusicTab';
import MiniGameTab from './tabs/MiniGameTab';
import PizzaIndexTab from './tabs/PizzaIndexTab';
import SurvivalAITab from './tabs/SurvivalAITab';
import KnowledgeFilesTab from './tabs/KnowledgeFilesTab';
import SurvivalManualTab from './tabs/SurvivalManualTab';
import BragaMapTab from './tabs/BragaMapTab';
import SettingsTab from './tabs/SettingsTab';
import IduTab from './tabs/IduTab';
import { t, useLang } from '@/i18n';

// Separadores cujos dados vêm da IA sem acesso à internet (não são dados reais)
const SIMULATED = ['dashboard', 'guerra', 'catastrofes', 'meteo', 'pizza'];

export default function App() {
  const country = useCountry();
  const location = useLocation();
  const navigate = useNavigate();
  const [booting, setBooting] = useState(true);
  const visibleTabs = useVisibleTabs();
  const { compact } = useSettings();
  const lang = useLang(); // ao mudar de idioma, os separadores voltam a abrir já no idioma novo
  const [threatLevel, setThreatLevel] = useState(0);
  // useCallback: o efeito do BootScreen depende de onComplete,
  // por isso a função tem de ser estável para a animação não reiniciar.
  // Rádio e Música ficam montados depois da primeira visita, para o som continuar ao mudar de separador
  const kept = useRef(new Set());
  const handleBootComplete = useCallback(() => setBooting(false), []);
  const handleThreat = useCallback((v) => setThreatLevel(Number(v) || 0), []);

  // separador ativo no <html>: o tema claro dá a cada separador a sua cor (títulos, ícones, estados ativos) — ver themeLight.css
  // (antes do return do arranque: os hooks têm de correr sempre pela mesma ordem)
  const tabNow = TABS.find((x) => x.path === location.pathname)?.id || 'dashboard';
  useEffect(() => { document.documentElement.dataset.tab = tabNow; }, [tabNow]);

  if (booting) return <BootScreen onComplete={handleBootComplete} />;

  const activeTab = TABS.find((t) => t.path === location.pathname)?.id || 'dashboard';
  const KEEP = ['radio', 'musica'];
  if (KEEP.includes(activeTab)) kept.current.add(activeTab);
  const elements = {
    dashboard: <DashboardTab onThreatLevelChange={handleThreat} />,
    noticias: <NoticiasTab />,
    alloy: <AlloyTab />,
    multimedia: <MediaTab />,
    guerra: <WarNewsTab />,
    economia: <EconomyTab />,
    ciber: <CyberTab />,
    greves: <StrikesTab />,
    catastrofes: <CatastropheTab />,
    meteo: <WeatherTab />,
    radio: <RadioTab />,
    musica: <MusicTab />,
    minijogo: <MiniGameTab />,
    pizza: <PizzaIndexTab />,
    assistente: <SurvivalAITab />,
    conhecimento: <KnowledgeFilesTab />,
    manual: <SurvivalManualTab />,
    mapa: <BragaMapTab />,
    idu: <IduTab />,
    definicoes: <SettingsTab />,
  };

  return (
    <div className="crt min-h-full">
      <div className="sticky z-30" style={{ top: 'env(safe-area-inset-top, 0px)' }}>
        <StatusBar threatLevel={threatLevel} />
        {!IS_ARTIFACT && <StrikeBanner />}
        <AlloyMiniBar />
        {IS_ARTIFACT && SIMULATED.includes(activeTab) && (
          <div className="sim-banner px-4 py-1.5 text-[10px] uppercase tracking-wider text-center" style={{ background: '#331a00', color: '#ffaa00', borderBottom: '1px solid #ffaa0044' }}>
            {t('Simulação — dados gerados por IA sem internet. Não são reais.')}
          </div>
        )}
      </div>
      {/* o Mr. Steel usa a largura toda no computador (barra lateral + conversa); os outros separadores ficam numa coluna */}
      <main key={lang} className={`${activeTab === 'assistente' ? 'max-w-6xl' : activeTab === 'minijogo' ? 'max-w-5xl' : 'max-w-2xl'} mx-auto pb-40`}>
        {/* ao mudar de país (viagem) os separadores voltam a montar e pedem os dados do novo país; o rádio e a música
            (mantidos montados abaixo) não são interrompidos — o rádio troca as emissoras pela própria chave */}
        <React.Fragment key={country.code || 'detecting'}>
        <Routes>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          {TABS.map((tab) => (
            <Route key={tab.id} path={tab.path} element={KEEP.includes(tab.id) ? null : elements[tab.id]} />
          ))}
          <Route path="/alertas" element={<Navigate to="/definicoes" replace />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
        </React.Fragment>
        {[...kept.current].map((id) => (
          <div key={id} hidden={activeTab !== id}>{elements[id]}</div>
        ))}
      </main>
      <HotBar />
      <TabBar tabs={visibleTabs} compact={compact} activeTab={activeTab} onTabChange={(id) => navigate(TABS.find((t) => t.id === id).path)} />
    </div>
  );
}
