import React, { useState, useCallback, useEffect, useMemo, useRef, createContext, useContext } from 'react';
import { 
  Activity, Cpu, ExternalLink, Sun, Moon, 
  Maximize2, Loader2, Minimize2, HelpCircle, 
  X, CheckCircle2, Layers, Zap, AlertTriangle, RefreshCw,
  Sparkles, Terminal
} from 'lucide-react';
 
/** * ==========================================
 * UTILITIES & MOCKS
 * ==========================================
 */
const generateId = () => crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2, 15);
 
// Mock analytics for performance monitoring
const analytics = {
  timing: (metric, duration, tags) => {
    console.log(`[Analytics] ${metric}: ${duration}ms`, tags);
  }
};
 
/** * ==========================================
 * GLOBAL STYLES (Memoized to prevent re-injection)
 * ==========================================
 */
const GlobalStyles = React.memo(() => (
  <style>{`
    @keyframes scan {
      0% { transform: translateY(-50%); opacity: 0; }
      20%, 80% { opacity: 0.6; }
      100% { transform: translateY(300px); opacity: 0; }
    }
    .hud-scan { animation: scan 3s ease-in-out infinite; }
    
    /* Scrollbar hiding for mobile tab rows */
    .hide-scrollbar::-webkit-scrollbar { display: none; }
    .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
  `}</style>
));
GlobalStyles.displayName = 'GlobalStyles';
 
/** * ==========================================
 * CONTEXTS
 * ==========================================
 */
const ThemeContext = createContext(null);
 
const ThemeProvider = ({ children }) => {
  const [isDark, setIsDark] = useState(true);
 
  const theme = useMemo(() => ({
    isDark,
    setIsDark,
    bg: isDark ? 'bg-[#000000]' : 'bg-[#fafafa]',
    text: isDark ? 'text-slate-200' : 'text-slate-800',
    islandBg: isDark ? 'bg-[#0a0a0a]/90 backdrop-blur-md sm:backdrop-blur-xl' : 'bg-white/90 backdrop-blur-md sm:backdrop-blur-xl',
    islandBorder: isDark ? 'ring-1 ring-white/10 shadow-2xl' : 'ring-1 ring-black/5 shadow-md',
    tabActive: isDark ? 'bg-[#1c1c1c] text-white ring-1 ring-white/15' : 'bg-white text-slate-900 ring-1 ring-black/5 shadow-sm',
    tabInactive: isDark ? 'text-slate-500 hover:text-slate-200' : 'text-slate-400 hover:text-slate-900',
  }), [isDark]);
 
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
};
 
const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used within a ThemeProvider');
  return context;
};
 
/** * ==========================================
 * ERROR BOUNDARY
 * ==========================================
 */
class EngineErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
 
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
 
  componentDidCatch(error, errorInfo) {
    console.error("Engine Rendering Error:", error, errorInfo);
  }
 
  render() {
    if (this.state.hasError) {
      return (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/90 text-white z-50">
          <AlertTriangle size={48} className="text-red-500 mb-4" />
          <h2 className="text-xl font-bold mb-2">Engine Crash Detected</h2>
          <p className="text-sm text-slate-400 mb-6">A critical error occurred while rendering this module.</p>
          <button 
            onClick={() => this.setState({ hasError: false, error: null })}
            className="px-6 py-2 bg-white text-black rounded-lg font-bold"
          >
            Attempt Recovery
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
 
/** * ==========================================
 * CUSTOM HOOKS
 * ==========================================
 */
const useToasts = () => {
  const [toasts, setToasts] = useState([]);
 
  const addToast = useCallback((message, type = 'success') => {
    const id = generateId();
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4000);
  }, []);
 
  const removeToast = useCallback((id) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);
 
  return { toasts, addToast, removeToast };
};
 
// ==========================================
// BUG FIX 1: useIframeManager — timer reset on unrelated tool load
//
// Root cause: loadedStates was in the useEffect dependency array, so whenever
// *any* tool finished loading and updated loadedStates, the effect re-ran for
// the active tab — cancelling and restarting its 10s timeout timer. A tool that
// took 9.9s could have its timer reset to 0 by a sibling tool loading at 9.8s.
//
// Fix: Mirror loadedStates into a ref (loadedStatesRef). The effect reads from
// the ref synchronously (no stale closure) but the ref is NOT a dependency, so
// the effect only fires when activeTabIndex or tools changes — which is correct.
// ==========================================
const useIframeManager = (tools, activeTabIndex, onEngineOnline) => {
  const [loadedStates, setLoadedStates] = useState({});
  const [errorStates, setErrorStates] = useState({});
  const [iframeKeys, setIframeKeys] = useState({});
  const loadStartTimes = useRef({});
 
  // Ref mirror: lets the effect read current loaded state without it being a dep
  const loadedStatesRef = useRef({});
  useEffect(() => {
    loadedStatesRef.current = loadedStates;
  }, [loadedStates]);
 
  // Performance timer & Timeout monitor
  useEffect(() => {
    const currentTool = tools[activeTabIndex];
 
    // Read via ref — no stale closure, and doesn't trigger this effect on load
    if (loadedStatesRef.current[currentTool.id]) return;
 
    loadStartTimes.current[currentTool.id] = performance.now();
 
    const timer = setTimeout(() => {
      setErrorStates(prev => ({ ...prev, [currentTool.id]: true }));
    }, 10000);
 
    return () => clearTimeout(timer);
  }, [activeTabIndex, tools]); // loadedStates intentionally omitted — read via ref
 
  const markLoaded = useCallback((toolId, toolName) => {
    const loadTime = Math.round(performance.now() - loadStartTimes.current[toolId]);
    analytics.timing('iframe.load', loadTime, { tool: toolName });
 
    setLoadedStates(prev => ({ ...prev, [toolId]: true }));
    setErrorStates(prev => ({ ...prev, [toolId]: false }));
    onEngineOnline(toolName);
  }, [onEngineOnline]);
 
  const resetEngine = useCallback((toolId) => {
    setLoadedStates(prev => ({ ...prev, [toolId]: false }));
    setErrorStates(prev => ({ ...prev, [toolId]: false }));
    setIframeKeys(prev => ({ ...prev, [toolId]: (prev[toolId] || 0) + 1 }));
  }, []);
 
  return { loadedStates, errorStates, iframeKeys, markLoaded, resetEngine };
};
 
/** * ==========================================
 * PRESENTATIONAL COMPONENTS
 * ==========================================
 */
 
const ToastContainer = ({ toasts, removeToast }) => (
  <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[100] flex flex-col gap-2 pointer-events-none w-[90%] sm:w-auto" role="status" aria-live="polite">
    {toasts.map(toast => (
      <div key={toast.id} className="flex items-center gap-3 px-4 sm:px-6 py-3 sm:py-4 rounded-2xl bg-slate-900/95 text-white ring-1 ring-white/10 shadow-2xl backdrop-blur-xl animate-in fade-in slide-in-from-bottom-4 pointer-events-auto">
        {toast.type === 'success' ? <CheckCircle2 size={18} className="text-emerald-500 flex-shrink-0" /> : <Zap size={18} className="text-blue-500 flex-shrink-0" />}
        <span className="text-xs sm:text-sm font-bold line-clamp-2">{toast.message}</span>
        <button onClick={() => removeToast(toast.id)} className="ml-auto sm:ml-4 opacity-50 hover:opacity-100 p-1" aria-label="Dismiss Notification">
          <X size={14} />
        </button>
      </div>
    ))}
  </div>
);
 
const NavigationBar = ({ tools, activeTab, setActiveTab, onRefresh, isRefreshing, onFocusMode }) => {
  const theme = useTheme();
  
  return (
    <nav className="fixed top-0 left-0 right-0 z-40 p-4 sm:p-6 flex flex-col sm:flex-row items-center justify-between gap-4 pointer-events-none" aria-label="Main Navigation">
      
      {/* Brand Island */}
      <div className={`pointer-events-auto flex items-center gap-3 px-4 py-2.5 rounded-2xl ${theme.islandBg} ${theme.islandBorder}`}>
        <Sparkles size={18} className="text-blue-500" aria-hidden="true" />
        <span className="font-bold tracking-tight text-sm hidden sm:inline-block">Materials Intel</span>
      </div>
 
      {/* Tabs Island - Mobile scrollable */}
      <div className={`pointer-events-auto flex p-1 rounded-2xl max-w-full overflow-x-auto hide-scrollbar ${theme.islandBg} ${theme.islandBorder}`} role="tablist">
        {tools.map((tool, index) => {
          const Icon = tool.icon;
          return (
            <button
              key={tool.id}
              role="tab"
              aria-selected={activeTab === index}
              onClick={() => setActiveTab(index)}
              className={`flex items-center gap-2 px-4 sm:px-6 py-2.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${activeTab === index ? theme.tabActive : theme.tabInactive}`}
            >
              <Icon size={14} className={activeTab === index ? (tool.color === 'blue' ? 'text-blue-400' : 'text-emerald-400') : ''} aria-hidden="true" />
              {tool.shortName}
            </button>
          );
        })}
      </div>
 
      {/* Controls Island */}
      <div className={`pointer-events-auto flex items-center gap-1 px-2 py-1.5 rounded-2xl ${theme.islandBg} ${theme.islandBorder}`}>
        <button aria-label="Toggle Theme" onClick={() => theme.setIsDark(!theme.isDark)} className="p-2 sm:p-2.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 transition-colors text-slate-500 dark:text-slate-400 hover:text-black dark:hover:text-white">
          {theme.isDark ? <Sun size={16} /> : <Moon size={16} />}
        </button>
        <button aria-label="Refresh Engine" onClick={onRefresh} className="p-2 sm:p-2.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 transition-colors text-slate-500 dark:text-slate-400 hover:text-black dark:hover:text-white">
          <RefreshCw size={16} className={isRefreshing ? 'animate-spin' : ''} />
        </button>
        <button aria-label="Enter Focus Mode" onClick={onFocusMode} className="p-2 sm:p-2.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 transition-colors text-slate-500 dark:text-slate-400 hover:text-black dark:hover:text-white hidden sm:block">
          <Maximize2 size={16} />
        </button>
        <div className="w-[1px] h-4 bg-slate-200 dark:bg-white/10 mx-1 hidden sm:block" aria-hidden="true" />
        <a aria-label="Open Source Engine" href={tools[activeTab].url} target="_blank" rel="noopener noreferrer" className="p-2 sm:p-2.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 transition-colors text-slate-500 dark:text-slate-400 hover:text-black dark:hover:text-white">
          <ExternalLink size={16} />
        </a>
      </div>
    </nav>
  );
};
 
const EngineFrame = ({ tool, isLoaded, hasError, onRetry, markLoaded, iframeKey, isFocusMode }) => {
  const theme = useTheme();
  const [loadingText, setLoadingText] = useState("Initializing kernel...");
 
  useEffect(() => {
    if (isLoaded) return;
 
    const sequences = ["Allocating memory...", "Pinging secure container...", "Loading datasets...", "Establishing bridge..."];
    let i = 0;
    const interval = setInterval(() => {
      setLoadingText(sequences[i % sequences.length]);
      i++;
    }, 1500);
    return () => clearInterval(interval);
  }, [isLoaded]);
 
  return (
    <div className={`absolute inset-0 transition-all duration-500 ease-in-out ${isFocusMode ? 'pt-0' : 'pt-28 sm:pt-[104px]'}`}>
      {!isLoaded && (
        <div className={`absolute inset-0 z-20 flex flex-col items-center justify-center backdrop-blur-xl ${theme.isDark ? 'bg-black/80' : 'bg-slate-50/80'}`}>
          <div className={`p-8 sm:p-10 rounded-2xl sm:rounded-[32px] ${theme.islandBorder} ${theme.isDark ? 'bg-[#0a0a0a]' : 'bg-white'} shadow-2xl flex flex-col items-center text-center max-w-[90%] sm:max-w-sm relative overflow-hidden`}>
            <div className={`absolute inset-x-0 h-[2px] w-full top-0 bg-${tool.color}-500 shadow-[0_0_15px_currentColor] hud-scan text-${tool.color}-500`} aria-hidden="true" />
            <Loader2 size={40} className={`animate-spin text-${tool.color}-500 mb-6`} />
            <h3 className={`text-lg sm:text-xl font-bold mb-2 ${theme.text}`}>{tool.name}</h3>
            
            <div className={`text-[10px] sm:text-xs font-mono mb-8 px-4 py-2 rounded-lg border flex items-center gap-2 ${theme.isDark ? 'bg-white/5 border-white/5 text-slate-400' : 'bg-black/5 border-black/5 text-slate-500'}`}>
              <Terminal size={12} /> {loadingText}
            </div>
 
            {hasError && (
              <div className="flex flex-col gap-4 animate-in fade-in duration-700 w-full">
                <div className="flex items-center justify-center gap-2 text-yellow-500 text-[10px] font-bold uppercase tracking-[0.1em] sm:tracking-[0.2em]">
                  <AlertTriangle size={14} /> Container Timeout
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <button onClick={onRetry} className={`flex-1 py-2.5 rounded-xl font-bold text-xs transition-colors ${theme.isDark ? 'bg-white/10 hover:bg-white/20 text-white' : 'bg-black/5 hover:bg-black/10 text-slate-800'}`}>
                    Retry Ping
                  </button>
                  <a href={tool.url} target="_blank" rel="noopener noreferrer" className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl font-bold text-xs text-white transition-colors bg-${tool.color}-600 hover:bg-${tool.color}-500`}>
                    Direct <ExternalLink size={12} />
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      
      <iframe
        key={iframeKey}
        src={tool.url}
        title={`${tool.name} Engine`}
        onLoad={() => markLoaded(tool.id, tool.shortName)}
        className="w-full h-full border-none bg-transparent"
        sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-downloads allow-popups-to-escape-sandbox"
      />
    </div>
  );
};
 
const WorkflowPanel = ({ isOpen, onClose }) => {
  const theme = useTheme();
  const panelRef = useRef(null);
 
  // Focus Trap & Escape Listener
  useEffect(() => {
    if (!isOpen) return;
 
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab' && panelRef.current) {
        const focusable = panelRef.current.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
 
    window.addEventListener('keydown', handleKeyDown);
    // Auto-focus first focusable element (consistent with focus trap logic above)
    const focusable = panelRef.current?.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    focusable?.[0]?.focus();
    
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);
 
  return (
    <div 
      className={`fixed inset-0 z-50 transition-all duration-500 ${isOpen ? 'visible' : 'invisible pointer-events-none'}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="workflow-title"
    >
      <div 
        className={`absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity duration-500 ${isOpen ? 'opacity-100' : 'opacity-0'} pointer-events-auto`} 
        onClick={onClose} 
        aria-hidden="true"
      />
      <div 
        ref={panelRef}
        className={`absolute top-0 right-0 h-full w-full max-w-md border-l transform transition-transform duration-500 p-6 sm:p-8 flex flex-col pointer-events-auto ${isOpen ? 'translate-x-0' : 'translate-x-full'} ${theme.isDark ? 'bg-[#0a0a0a] border-white/10' : 'bg-white border-black/10'}`}
      >
        <div className="flex items-center justify-between mb-8 sm:mb-12">
          <h2 id="workflow-title" className={`text-lg sm:text-xl font-bold flex items-center gap-3 ${theme.text}`}>
            <Layers className="text-blue-500" aria-hidden="true" /> Workflow Architecture
          </h2>
          <button aria-label="Close Workflow Panel" onClick={onClose} className={`p-2 rounded-lg transition-colors ${theme.isDark ? 'hover:bg-white/5 text-white' : 'hover:bg-black/5 text-slate-800'}`}>
            <X size={20} />
          </button>
        </div>
        
        <div className="space-y-10 sm:space-y-12 flex-grow relative">
          <div className={`absolute left-[23px] sm:left-[27px] top-8 bottom-8 w-[2px] ${theme.isDark ? 'bg-white/10' : 'bg-black/5'}`} aria-hidden="true" />
          
          <div className="relative pl-14 sm:pl-16">
            <div className={`absolute left-0 top-0 w-12 h-12 rounded-xl border flex items-center justify-center z-10 ${theme.isDark ? 'bg-black border-blue-500/50 text-blue-500' : 'bg-white border-blue-200 shadow-sm text-blue-600'}`}>
              <Activity size={20} aria-hidden="true" />
            </div>
            <h3 className={`text-[10px] sm:text-xs font-bold uppercase tracking-widest mb-1 sm:mb-2 ${theme.isDark ? 'text-blue-400' : 'text-blue-600'}`}>Phase 1: Chemistry Engine</h3>
            <p className={`text-xs sm:text-sm leading-relaxed ${theme.isDark ? 'text-slate-400' : 'text-slate-600'}`}>Define alloy chemistry and resolve thermodynamic equilibrium using ABAJIS-SteelLab deterministic modeling.</p>
          </div>
 
          <div className="relative pl-14 sm:pl-16">
            <div className={`absolute left-0 top-0 w-12 h-12 rounded-xl border flex items-center justify-center z-10 ${theme.isDark ? 'bg-black border-emerald-500/50 text-emerald-500' : 'bg-white border-emerald-200 shadow-sm text-emerald-600'}`}>
              <Cpu size={20} aria-hidden="true" />
            </div>
            <h3 className={`text-[10px] sm:text-xs font-bold uppercase tracking-widest mb-1 sm:mb-2 ${theme.isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>Phase 2: Predictive Inference</h3>
            <p className={`text-xs sm:text-sm leading-relaxed ${theme.isDark ? 'text-slate-400' : 'text-slate-600'}`}>Map precise mechanical property outcomes via MAST IQ machine learning inferences derived from Phase 1 data.</p>
          </div>
        </div>
        
        <button onClick={onClose} className="w-full py-3.5 sm:py-4 mt-6 rounded-xl bg-blue-600 text-white font-bold hover:bg-blue-500 transition-all shadow-lg active:scale-[0.98] focus:ring-2 focus:ring-blue-400 focus:outline-none">
          Acknowledge & Resume
        </button>
      </div>
    </div>
  );
};
 
/** * ==========================================
 * MAIN APPLICATION WRAPPER
 * ==========================================
 */
const AppContent = () => {
  const theme = useTheme();
  const [activeTab, setActiveTab] = useState(0);
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
 
  const { toasts, addToast, removeToast } = useToasts();
 
  const tools = useMemo(() => [
    {
      id: 'abajis',
      name: 'Phase & Thermodynamics',
      shortName: 'ABAJIS-SteelLab',
      url: 'https://abajis244.github.io/iron-carbon-sim',
      icon: Activity,
      color: 'blue',
    },
    {
      id: 'mast',
      name: 'Mechanical Predictions',
      shortName: 'MAST IQ',
      url: 'https://mast-steel.streamlit.app/?embed=true',
      icon: Cpu,
      color: 'emerald',
    }
  ], []);
 
  const { loadedStates, errorStates, iframeKeys, markLoaded, resetEngine } = useIframeManager(
    tools, 
    activeTab, 
    (name) => addToast(`${name} Engine Online`, 'success')
  );
 
  const handleRefresh = useCallback(() => {
    resetEngine(tools[activeTab].id);
    addToast(`Rebooting ${tools[activeTab].shortName}...`, 'info');
  }, [activeTab, tools, resetEngine, addToast]);
 
  return (
    <div className={`flex flex-col h-screen w-full font-sans overflow-hidden transition-colors duration-700 ${theme.bg} ${theme.text}`}>
      <GlobalStyles />
      
      {!isFocusMode && (
        <NavigationBar 
          tools={tools}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          onRefresh={handleRefresh}
          isRefreshing={!loadedStates[tools[activeTab].id]}
          onFocusMode={() => setIsFocusMode(true)}
        />
      )}
 
      {isFocusMode && (
        <button 
          onClick={() => setIsFocusMode(false)}
          className="fixed top-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-6 py-3 rounded-full bg-black border border-white/10 text-white font-bold text-sm hover:scale-105 transition-all shadow-2xl focus:outline-none focus:ring-2 focus:ring-white/50"
          aria-label="Exit Focus Mode"
        >
          <Minimize2 size={16} /> Exit Focus
        </button>
      )}
 
      <main className="flex-1 relative w-full h-full" id="main-viewport">
        <EngineErrorBoundary>
          {tools.map((tool, index) => (
            <div 
              key={tool.id} 
              className={`absolute inset-0 transition-opacity duration-700 ${activeTab === index ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'}`}
              aria-hidden={activeTab !== index}
            >
              {/* ==========================================
                BUG FIX 2: iframe unmounting on tab switch
 
                Root cause: `activeTab === index && <EngineFrame />` conditionally
                unmounts the iframe whenever a different tab is selected. For
                Streamlit especially, this destroys the WebSocket session and all
                in-app state (form inputs, computed results, scroll position),
                forcing a full cold reload on every tab switch.
 
                Fix: Render ALL iframes unconditionally so they stay mounted and
                connected. Visibility is controlled purely by the parent div's
                opacity + pointer-events classes (already in place), which hides
                inactive frames without destroying them.
              ========================================== */}
              <EngineFrame 
                tool={tool}
                isLoaded={loadedStates[tool.id]}
                hasError={errorStates[tool.id]}
                onRetry={() => resetEngine(tool.id)}
                markLoaded={markLoaded}
                iframeKey={iframeKeys[tool.id]}
                isFocusMode={isFocusMode}
              />
            </div>
          ))}
        </EngineErrorBoundary>
      </main>
 
      {!isFocusMode && (
        <button
          aria-label="Open Workflow Guide"
          aria-expanded={isHelpOpen}
          onClick={() => setIsHelpOpen(true)}
          className={`fixed bottom-6 right-6 sm:bottom-8 sm:right-8 z-40 p-3 sm:p-4 rounded-2xl shadow-2xl backdrop-blur-xl transition-all hover:scale-110 focus:outline-none focus:ring-2 focus:ring-blue-500 ${theme.islandBg} ${theme.islandBorder}`}
        >
          <HelpCircle size={24} className="text-blue-500" />
        </button>
      )}
 
      <WorkflowPanel isOpen={isHelpOpen} onClose={() => setIsHelpOpen(false)} />
      <ToastContainer toasts={toasts} removeToast={removeToast} />
    </div>
  );
};
 
export default function App() {
  return (
    <ThemeProvider>
      <AppContent />
    </ThemeProvider>
  );
}