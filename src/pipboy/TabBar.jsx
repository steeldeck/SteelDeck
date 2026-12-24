import React from 'react';
import { motion } from 'framer-motion';
import { usePipBoySound } from './usePipBoySound';
import { t } from '@/i18n';
import { useTabAlerts } from '@/tabAlerts';
import { useUi } from '@/media/mediaUi';

export default function TabBar({ tabs, activeTab, onTabChange, compact = false }) {
  const { playTabSound } = usePipBoySound();
  const alerts = useTabAlerts(); // tab.alert = o separador pode ter alertas; o ponto só aparece se houver algum ativo
  
  const { vault } = useUi(); // com o VaultCine aberto, o separador Holotape mostra esse nome
  const isVault = (tab) => vault && tab.id === 'multimedia';
  const name = (tab) => (isVault(tab) ? 'VaultCine' : t(tab.label));

  const handleTabClick = (tabId) => {
    playTabSound();
    onTabChange(tabId);
  };
  
  return (
    <div 
      className="tabbar fixed bottom-0 left-0 right-0 flex overflow-x-auto no-scrollbar z-50" 
      style={{ 
        borderTop: '1px solid rgb(var(--c) / 0.2)',
        background: 'rgb(var(--cd) / 0.6)',
        backdropFilter: 'blur(10px)',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
    >
      {tabs.map((tab) => (
        <button
          key={tab.id}
          onClick={() => handleTabClick(tab.id)}
          data-tabid={tab.id}
          aria-current={activeTab === tab.id ? 'page' : undefined}
          className="relative px-3 py-3 text-xs uppercase tracking-wider whitespace-nowrap transition-all flex flex-col items-center gap-1 flex-1 shrink-0"
          aria-label={name(tab)}
          style={{
            color: isVault(tab) ? '#d4a843' : activeTab === tab.id ? 'rgb(var(--c))' : 'rgb(var(--c) / 0.33)',
            background: activeTab === tab.id ? 'rgb(var(--c) / 0.06)' : 'transparent',
            fontSize: '10px',
            minWidth: compact ? 44 : isVault(tab) ? 92 : 68,
          }}
        >
          {tab.icon && <tab.icon size={16} />}
          {!compact && <span className="truncate w-full text-center">{name(tab)}</span>}
          
          {activeTab === tab.id && (
            <motion.div
              layoutId="activeTab"
              className="absolute top-0 left-0 right-0 h-[2px]"
              style={{ background: isVault(tab) ? '#d4a843' : 'rgb(var(--c))' }}
              transition={{ type: 'spring', stiffness: 500, damping: 35 }}
            />
          )}
          
          {tab.alert && alerts[tab.id] && (
            <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: '#ff0000' }} />
          )}
        </button>
      ))}
    </div>
  );
}
