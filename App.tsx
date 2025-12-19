
import React, { useState, useRef, useEffect } from 'react';
import JSZip from 'jszip';
import { ICONS, MOOD_PRESETS, BACKGROUND_PRESETS } from './constants';
import { AppState, ArtDirectionSuggestion, GenerationResult, AspectRatio, ColorGrade, CreativeControls } from './types';
import { getArtDirection, generateModelShoot } from './services/geminiService';

export default function App() {
  const [state, setState] = useState<AppState & { 
    activeMode: 'product' | 'props' | 'model' | 'background';
    showAdvancedMenu: boolean;
    ecommercePack: 'Off' | 'Essential' | 'Plus' | 'Dynamic';
  }>({
    productImage: null,
    propsImage: null,
    modelImage: null,
    backgroundBase: null,
    customBackgroundImage: null,
    selectedBackgroundPresetId: null,
    suggestions: [],
    results: [],
    isGenerating: false,
    isAnalyzing: false,
    currentMood: 'minimalist',
    productDescription: '',
    customPrompt: '',
    creativeControls: {
      hyperRealism: true,
      cinematicLook: false,
    },
    colorGrade: ColorGrade.NONE,
    activeMode: 'product',
    showAdvancedMenu: false,
    ecommercePack: 'Off'
  });
  
  const [selectedRatio, setSelectedRatio] = useState<AspectRatio>(AspectRatio.PORTRAIT);
  const [imageCount, setImageCount] = useState<number>(1);
  const [selectedConcept, setSelectedConcept] = useState<number | null>(null);
  const [isZipping, setIsZipping] = useState(false);
  const [zoomedResult, setZoomedResult] = useState<GenerationResult | null>(null);
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const backgroundInputRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, targetMode?: string) => {
    const file = e.target.files?.[0];
    const mode = targetMode || state.activeMode;
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const base64 = event.target?.result as string;
        if (mode === 'background') {
          setState(prev => ({ 
            ...prev, 
            customBackgroundImage: base64,
            selectedBackgroundPresetId: 'custom'
          }));
        } else {
          const key = mode === 'product' ? 'productImage' : mode === 'props' ? 'propsImage' : 'modelImage';
          setState(prev => ({ 
            ...prev, 
            [key]: base64,
            suggestions: mode === 'product' ? [] : prev.suggestions
          }));
          if (mode === 'product') {
            analyzeProduct(base64, state.currentMood, state.productDescription);
          }
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const analyzeProduct = async (image: string | null, mood: string, description: string) => {
    if (!image) return;
    setState(prev => ({ ...prev, isAnalyzing: true }));
    try {
      const suggestions = await getArtDirection(image, mood, description);
      setState(prev => ({ ...prev, suggestions, isAnalyzing: false }));
    } catch (error) {
      console.error("Analysis failed:", error);
      setState(prev => ({ ...prev, isAnalyzing: false }));
    }
  };

  const downloadImage = (base64Data: string, filename: string) => {
    try {
      const parts = base64Data.split(';base64,');
      const contentType = parts[0].split(':')[1];
      const raw = window.atob(parts[1]);
      const rawLength = raw.length;
      const uInt8Array = new Uint8Array(rawLength);
      for (let i = 0; i < rawLength; ++i) {
        uInt8Array[i] = raw.charCodeAt(i);
      }
      const blob = new Blob([uInt8Array], { type: contentType });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      setTimeout(() => {
        document.body.removeChild(link);
        window.URL.revokeObjectURL(url);
      }, 100);
    } catch (error) {
      console.error("Manual download failed:", error);
    }
  };

  const downloadAllResults = async () => {
    if (state.results.length === 0 || isZipping) return;
    
    setIsZipping(true);
    try {
      const zip = new JSZip();
      const folder = zip.folder("Lumina_Studio_Exports");
      
      state.results.forEach((res, index) => {
        const base64Data = res.imageUrl.split(';base64,')[1];
        folder?.file(`Shot_${index + 1}_${res.id}.png`, base64Data, { base64: true });
      });

      const content = await zip.generateAsync({ type: "blob" });
      const url = window.URL.createObjectURL(content);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Lumina_Production_Assets_${Date.now()}.zip`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error("Zip generation failed:", error);
      state.results.forEach((res, index) => {
        setTimeout(() => {
          downloadImage(res.imageUrl, `Lumina_Shoot_${res.id}.png`);
        }, index * 250);
      });
    } finally {
      setIsZipping(false);
    }
  };

  const handleGenerate = async () => {
    if (!state.productImage && !state.customPrompt) return;
    
    setState(prev => ({ ...prev, isGenerating: true }));
    try {
      let basePrompt = state.customPrompt || (selectedConcept !== null ? state.suggestions[selectedConcept].prompt : "Professional commercial product photography");
      
      const backgroundPreset = BACKGROUND_PRESETS.find(p => p.id === state.selectedBackgroundPresetId);
      if (backgroundPreset && state.selectedBackgroundPresetId !== 'custom') {
        basePrompt += `. Set the scene ${backgroundPreset.prompt}.`;
      }

      const modifiers = [];
      if (state.creativeControls.hyperRealism) modifiers.push("ultra photorealistic, high-end product texture, macro lens");
      if (state.creativeControls.cinematicLook) modifiers.push("soft luxury lighting, depth of field, premium studio environment");
      if (state.colorGrade !== ColorGrade.NONE) modifiers.push(`color style: ${state.colorGrade}`);
      if (state.ecommercePack !== 'Off') modifiers.push(`ecommerce ${state.ecommercePack} photography standards`);

      const fullPrompt = `${basePrompt}. ${modifiers.join(", ")}. ${state.productDescription}`;

      const generationPromises = Array.from({ length: imageCount }).map(async (_, idx) => {
        const variationSuffix = imageCount > 1 ? `, variation ${idx + 1}, unique angle` : "";
        const bgToPass = state.selectedBackgroundPresetId === 'custom' ? state.customBackgroundImage : null;
        const imageUrl = await generateModelShoot(state.productImage || '', `${fullPrompt}${variationSuffix}`, selectedRatio, bgToPass);
        return {
          id: Math.random().toString(36).substring(7),
          imageUrl,
          prompt: fullPrompt,
          artDirection: selectedConcept !== null ? state.suggestions[selectedConcept].title : "Ecommerce Shot",
          timestamp: Date.now()
        };
      });

      const newResults = await Promise.all(generationPromises);
      setState(prev => ({
        ...prev,
        results: [...newResults, ...prev.results],
        isGenerating: false
      }));
    } catch (error) {
      console.error("Generation failed:", error);
      setState(prev => ({ ...prev, isGenerating: false }));
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#050505] text-white overflow-hidden font-sans selection:bg-purple-500/30">
      {/* Zoom Modal */}
      {zoomedResult && (
        <div 
          className="fixed inset-0 z-[100] bg-black/95 backdrop-blur-2xl flex items-center justify-center p-4 lg:p-12 animate-in fade-in duration-300"
          onClick={() => setZoomedResult(null)}
        >
          <div className="absolute top-8 right-8 flex items-center gap-4 z-50">
            <button 
              onClick={(e) => { e.stopPropagation(); downloadImage(zoomedResult.imageUrl, `Lumina_Zoomed_${zoomedResult.id}.png`); }}
              className="bg-white/10 hover:bg-white text-white hover:text-black p-4 rounded-full transition-all backdrop-blur-md active:scale-95 shadow-2xl"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M4 16v1a2 2 0 002 2h12a2 2 0 002-2v-1M7 10l5 5m0 0l5-5m-5 5V3"/></svg>
            </button>
            <button 
              className="bg-white/10 hover:bg-red-500 text-white p-4 rounded-full transition-all backdrop-blur-md active:scale-90 shadow-2xl"
              onClick={() => setZoomedResult(null)}
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M6 18L18 6M6 6l12 12"/></svg>
            </button>
          </div>
          
          <div 
            className="relative w-full h-full max-w-7xl flex flex-col items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            <img 
              src={zoomedResult.imageUrl} 
              className="max-w-full max-h-[85vh] object-contain rounded-2xl shadow-[0_0_100px_rgba(168,85,247,0.2)] animate-in zoom-in-95 duration-500" 
              alt="Zoomed Result" 
            />
            <div className="mt-8 text-center space-y-2 animate-in slide-in-from-bottom-4 duration-700">
               <p className="text-[10px] font-black uppercase tracking-[0.4em] text-purple-400">Master Output Production</p>
               <h3 className="text-2xl font-black uppercase tracking-tight text-white/90">{zoomedResult.artDirection}</h3>
               <p className="text-white/30 text-[11px] font-medium max-w-xl italic">"{zoomedResult.prompt.slice(0, 150)}..."</p>
            </div>
          </div>
        </div>
      )}

      {/* Dynamic Header */}
      <header className="h-14 border-b border-white/5 flex items-center justify-between px-6 bg-[#0c0c0c]/80 backdrop-blur-xl z-50">
        <div className="flex items-center gap-8">
          <div className="flex items-center gap-2.5">
             <div className="w-8 h-8 bg-gradient-to-tr from-purple-600 to-indigo-600 rounded-lg flex items-center justify-center shadow-lg shadow-purple-600/20">
               <ICONS.Sparkles className="w-4.5 h-4.5 text-white" />
             </div>
             <span className="font-bold text-lg tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-white to-white/60">Ecommerce Suite</span>
          </div>
          
          <div className="flex items-center bg-white/[0.03] p-0.5 rounded-xl border border-white/5">
            <button 
              onClick={() => setState(prev => ({ ...prev, activeMode: 'model' }))}
              className={`px-4 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-2 transition-all ${state.activeMode === 'model' ? 'bg-white/10 text-white shadow-inner' : 'text-white/30 hover:text-white/50'}`}
            >
              <ICONS.Shirt className="w-3.5 h-3.5" /> Apparel
            </button>
            <button 
              onClick={() => setState(prev => ({ ...prev, activeMode: 'product' }))}
              className={`px-4 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-2 transition-all ${state.activeMode === 'product' ? 'bg-white/10 text-white shadow-inner' : 'text-white/30 hover:text-white/50'}`}
            >
              <ICONS.Box className="w-3.5 h-3.5" /> Product
            </button>
            <div className="relative group">
              <button 
                onClick={() => setState(prev => ({ ...prev, showAdvancedMenu: !prev.showAdvancedMenu }))}
                className="px-3 py-1.5 text-white/30 hover:text-white transition-colors"
              >
                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20"><path d="M6 10a2 2 0 11-4 0 2 2 0 014 0zM12 10a2 2 0 11-4 0 2 2 0 014 0zM16 12a2 2 0 100-4 2 2 0 000 4z" /></svg>
              </button>
              {state.showAdvancedMenu && (
                <div className="absolute top-full right-0 mt-3 w-52 bg-[#121212] border border-white/10 rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.5)] overflow-hidden z-[100] animate-in slide-in-from-top-2 duration-200">
                  <div className="p-2 border-b border-white/5">
                    <p className="px-3 py-1 text-[9px] font-black uppercase text-white/20 tracking-widest">Studio Tools</p>
                  </div>
                  {[
                    { label: 'Chat Studio', icon: '💬' },
                    { label: 'Design Editor', icon: '🎨' },
                    { label: 'Re-imagine', icon: '🪄' },
                    { label: 'Logo Studio', icon: '🏷️' },
                    { label: 'Multipose', icon: '🕴️' },
                    { label: 'One To Many', icon: '🧊' }
                  ].map(item => (
                    <button key={item.label} className="w-full px-4 py-3 text-left text-[11px] font-bold hover:bg-white/5 text-white/60 hover:text-white flex items-center gap-3 transition-colors border-b border-white/[0.02] last:border-0">
                      <span className="text-sm opacity-50">{item.icon}</span>
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-4">
           <div className="hidden lg:flex items-center gap-2 text-[10px] font-black text-white/20 bg-white/5 px-4 py-1.5 rounded-full uppercase tracking-widest">
             <div className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-pulse" />
             AI Credits Active
           </div>
           <button 
             onClick={handleGenerate}
             disabled={state.isGenerating || (!state.productImage && !state.customPrompt)}
             className="relative overflow-hidden group bg-purple-600 hover:bg-purple-500 disabled:opacity-30 disabled:cursor-not-allowed text-white px-8 py-2.5 rounded-xl font-bold text-[13px] shadow-xl shadow-purple-600/30 transition-all active:scale-95"
           >
             <div className="flex items-center gap-2 relative z-10">
               {state.isGenerating ? <ICONS.Loader className="w-4 h-4" /> : <ICONS.Sparkles className="w-4 h-4" />}
               Generate
             </div>
             <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-1000" />
           </button>
        </div>
      </header>

      {/* Main Studio Layout */}
      <div className="flex-1 flex overflow-hidden">
        
        {/* Left Side: Specialized Inputs */}
        <aside className="w-[340px] border-r border-white/5 flex flex-col bg-[#080808] overflow-y-auto custom-scrollbar">
          <div className="p-6 space-y-8">
            <div className="flex items-center justify-between">
              <h2 className="text-[10px] font-black uppercase tracking-[0.25em] text-white/20">Input Pipeline</h2>
              <span className="text-[9px] px-2 py-0.5 rounded bg-white/5 text-white/40 font-mono">STEP 01</span>
            </div>
            
            <div className="flex p-1 bg-white/[0.02] rounded-xl border border-white/5">
               {(['product', 'props', 'model'] as const).map(mode => (
                 <button 
                   key={mode}
                   onClick={() => setState(prev => ({ ...prev, activeMode: mode }))}
                   className={`flex-1 py-2 rounded-lg text-[10px] font-black uppercase transition-all ${state.activeMode === mode ? 'bg-white/10 text-white shadow-sm' : 'text-white/20 hover:text-white/40'}`}
                 >
                   {mode}
                 </button>
               ))}
            </div>

            {/* Studio-ready Upload area */}
            <div className="space-y-4">
              <div 
                onClick={() => fileInputRef.current?.click()}
                className="group relative aspect-square border-2 border-dashed border-white/10 rounded-3xl flex flex-col items-center justify-center gap-4 transition-all cursor-pointer hover:border-purple-500/50 hover:bg-purple-500/5 overflow-hidden shadow-2xl"
              >
                <input type="file" ref={fileInputRef} className="hidden" onChange={(e) => handleFileUpload(e)} accept="image/*" />
                
                {((state.activeMode === 'product' && state.productImage) || (state.activeMode === 'props' && state.propsImage) || (state.activeMode === 'model' && state.modelImage)) ? (
                  <div className="relative w-full h-full p-6">
                    <img 
                      src={(state.activeMode === 'product' ? state.productImage : state.activeMode === 'props' ? state.propsImage : state.modelImage)!} 
                      className="w-full h-full object-contain transition-transform group-hover:scale-105 duration-700" 
                    />
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                       <p className="text-[10px] font-black uppercase tracking-widest bg-white text-black px-4 py-2 rounded-full">Replace Asset</p>
                    </div>
                  </div>
                ) : (
                  <div className="text-center p-8 group-hover:scale-105 transition-transform duration-500">
                    <div className="w-16 h-16 rounded-2xl bg-white/[0.03] border border-white/10 flex items-center justify-center mx-auto mb-5 text-white/10 group-hover:text-purple-400 group-hover:border-purple-500/20 transition-all">
                       <ICONS.Box className="w-8 h-8" />
                    </div>
                    <p className="text-[13px] font-bold mb-1.5">Capture {state.activeMode}</p>
                    <p className="text-[10px] text-white/20 font-medium tracking-tight">Support RAW, JPG, PNG up to 10MB</p>
                  </div>
                )}
              </div>

              {/* Product Description Input */}
              <div className="bg-white/[0.02] border border-white/5 rounded-2xl p-5 space-y-4">
                 <div className="flex items-center justify-between">
                   <h3 className="text-[10px] font-black uppercase tracking-widest text-white/20">Product Details</h3>
                   <ICONS.Box className="w-3 h-3 text-white/20" />
                 </div>
                 <textarea 
                   value={state.productDescription}
                   onChange={(e) => setState(prev => ({ ...prev, productDescription: e.target.value }))}
                   placeholder="Describe your product (e.g., 'A minimalist ceramic coffee mug with a matte finish')"
                   className="w-full h-24 bg-black/40 border border-white/5 rounded-xl p-3 text-[11px] font-medium resize-none focus:outline-none focus:border-purple-500/30 transition-all placeholder:text-white/5"
                 />
                 <p className="text-[9px] text-white/10 italic">This helps our Art Director understand the scale, material, and purpose of your asset.</p>
              </div>
              
              {/* Product Insight area */}
              <div className="bg-white/[0.02] border border-white/5 rounded-2xl p-5 space-y-4 shadow-sm">
                 <div className="flex items-center justify-between">
                   <h3 className="text-[10px] font-black uppercase tracking-widest text-white/20">Style Suggestion</h3>
                   <div className="flex items-center gap-2">
                     {state.productImage && (
                       <button 
                        onClick={() => analyzeProduct(state.productImage, state.currentMood, state.productDescription)}
                        disabled={state.isAnalyzing}
                        className="text-white/20 hover:text-purple-400 transition-colors"
                        title="Re-analyze based on new description"
                       >
                         <svg className={`w-3.5 h-3.5 ${state.isAnalyzing ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg>
                       </button>
                     )}
                     {state.isAnalyzing && <ICONS.Loader className="w-3 h-3 text-purple-400" />}
                   </div>
                 </div>
                 
                 {state.suggestions.length > 0 ? (
                   <div className="space-y-3">
                     {state.suggestions.slice(0, 3).map((s, i) => (
                       <button 
                         key={i} 
                         onClick={() => setSelectedConcept(i)}
                         className={`w-full text-left p-4 rounded-xl border text-[11px] transition-all relative overflow-hidden group ${selectedConcept === i ? 'bg-purple-600/10 border-purple-500 shadow-[0_0_20px_rgba(168,85,247,0.1)]' : 'bg-black/40 border-white/5 hover:border-white/10'}`}
                       >
                         <div className="relative z-10">
                           <p className={`font-black uppercase tracking-tight mb-1 ${selectedConcept === i ? 'text-purple-400' : 'text-white/80'}`}>{s.title}</p>
                           <p className="text-white/40 line-clamp-2 leading-relaxed font-medium">{s.description}</p>
                         </div>
                         {selectedConcept === i && <div className="absolute right-0 top-0 bottom-0 w-1 bg-purple-500" />}
                       </button>
                     ))}
                   </div>
                 ) : (
                   <div className="py-12 flex flex-col items-center justify-center gap-4 text-white/10">
                     <ICONS.Palette className="w-8 h-8 opacity-20" />
                     <p className="text-[10px] font-black uppercase tracking-[0.2em]">Awaiting Input Analysis</p>
                   </div>
                 )}
              </div>
            </div>
          </div>
        </aside>

        {/* Center: Main Stage Canvas */}
        <main className="flex-1 bg-[#050505] relative overflow-hidden flex flex-col border-r border-white/5">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(99,102,241,0.03),transparent)] pointer-events-none" />
          
          <div className="flex-1 flex flex-col items-center justify-center p-10 relative">
            <div className="absolute top-8 left-1/2 -translate-x-1/2 flex items-center gap-4 bg-white/[0.02] border border-white/5 px-6 py-2 rounded-full backdrop-blur-md">
              <span className="w-1 h-1 rounded-full bg-purple-500" />
              <span className="text-[11px] font-black uppercase tracking-[0.4em] text-white/30 select-none">Stage Viewport 01</span>
              <span className="w-1 h-1 rounded-full bg-purple-500" />
              
              {state.results.length > 0 && (
                <>
                  <div className="w-px h-3 bg-white/10 mx-2" />
                  <button 
                    onClick={downloadAllResults}
                    disabled={isZipping}
                    className={`flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-purple-400 hover:text-white transition-colors group ${isZipping ? 'zipping' : ''}`}
                  >
                    {isZipping ? (
                      <ICONS.Loader className="w-3.5 h-3.5" />
                    ) : (
                      <svg className="w-3.5 h-3.5 group-hover:scale-110 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M4 16v1a2 2 0 002 2h12a2 2 0 002-2v-1M7 10l5 5m0 0l5-5m-5 5V3"/></svg>
                    )}
                    {isZipping ? 'Archiving...' : 'Download All (.zip)'}
                    <span className="bg-purple-600/20 text-purple-400 px-1.5 py-0.5 rounded text-[8px] font-bold ml-1">{state.results.length}</span>
                  </button>
                </>
              )}
            </div>
            
            {state.results.length > 0 ? (
              <div className="w-full h-full max-w-6xl overflow-y-auto custom-scrollbar p-6 pt-12">
                 <div className={`grid gap-8 ${imageCount === 1 ? 'grid-cols-1 max-w-2xl mx-auto' : imageCount <= 4 ? 'grid-cols-2' : 'grid-cols-3'}`}>
                    {state.results.slice(0, imageCount).map((res) => (
                      <div key={res.id} className="group relative aspect-square bg-[#111] rounded-[2.5rem] overflow-hidden border border-white/5 shadow-2xl transition-all hover:scale-[1.01] hover:shadow-purple-500/5">
                        <img src={res.imageUrl} className="w-full h-full object-cover" />
                        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-all duration-500 flex flex-col justify-between p-8 translate-y-4 group-hover:translate-y-0">
                          {/* Top Action Bar (Single Download & Zoom) */}
                          <div className="flex justify-end gap-3 translate-y--4 group-hover:translate-y-0 transition-transform duration-500 delay-75">
                             <button 
                               onClick={() => setZoomedResult(res)}
                               className="bg-white/10 hover:bg-white text-white hover:text-black p-3 rounded-2xl transition-all backdrop-blur-md active:scale-90 shadow-xl"
                               title="Zoom"
                             >
                               <ICONS.Zoom className="w-5 h-5" />
                             </button>
                             <button 
                               onClick={() => downloadImage(res.imageUrl, `Lumina_Shoot_${res.id}.png`)}
                               className="bg-white/10 hover:bg-purple-500 text-white p-3 rounded-2xl transition-all backdrop-blur-md active:scale-90 shadow-xl"
                               title="Download"
                             >
                               <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M4 16v1a2 2 0 002 2h12a2 2 0 002-2v-1M7 10l5 5m0 0l5-5m-5 5V3"/></svg>
                             </button>
                          </div>
                          
                          {/* Bottom Label */}
                          <div className="space-y-1 translate-y-4 group-hover:translate-y-0 transition-transform duration-500 delay-100">
                             <p className="text-[10px] font-black uppercase tracking-[0.2em] text-purple-400">Master Output</p>
                             <h4 className="text-lg font-black text-white uppercase tracking-tight">{res.artDirection}</h4>
                          </div>
                        </div>
                      </div>
                    ))}
                 </div>
              </div>
            ) : (
              <div className="text-center space-y-8 animate-in fade-in duration-1000">
                <div className="w-24 h-24 bg-white/[0.02] border border-white/5 rounded-[2rem] flex items-center justify-center mx-auto shadow-2xl relative">
                  <ICONS.Box className="w-10 h-10 text-white/10" />
                  <div className="absolute inset-0 border border-purple-500/20 rounded-[2rem] animate-pulse" />
                </div>
                <div className="max-w-md space-y-3">
                  <h2 className="text-xl font-black uppercase tracking-[0.15em] text-white/60">Ready for Production</h2>
                  <p className="text-[12px] text-white/20 leading-relaxed font-medium max-w-xs mx-auto">Upload your product assets to begin the automated photography pipeline. Our Art Director AI will handle the rest.</p>
                </div>
              </div>
            )}
          </div>
          
          {/* Studio Prompt Bar */}
          <div className="h-24 border-t border-white/5 bg-[#080808]/80 backdrop-blur-xl flex items-center px-10 gap-6">
             <div className="flex-1 relative group">
                <textarea 
                  value={state.customPrompt}
                  onChange={(e) => setState(prev => ({ ...prev, customPrompt: e.target.value }))}
                  placeholder="Override Art Direction with Custom Instructions..."
                  className="w-full h-14 bg-white/[0.03] border border-white/10 rounded-2xl px-12 py-4.5 text-[11px] font-bold tracking-tight resize-none focus:outline-none focus:border-purple-500/40 transition-all placeholder:text-white/10"
                />
                <div className="absolute left-4.5 top-1/2 -translate-y-1/2 text-white/20 group-focus-within:text-purple-500 transition-colors">
                  <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M4 2a2 2 0 00-2 2v11a3 3 0 106 0V4a2 2 0 00-2-2H4zm1 14a1 1 0 100-2 1 1 0 000 2zm5-1.757l4.9-4.9a2 2 0 000-2.828L13.485 5.1a2 2 0 00-2.828 0L10 5.757v8.486zM16 18H9.071l6-6H16a2 2 0 012 2v2a2 2 0 01-2 2z" clipRule="evenodd" /></svg>
                </div>
             </div>
             <button className="flex items-center gap-3 bg-white/[0.03] hover:bg-white/[0.06] text-white/40 hover:text-white px-6 py-3.5 rounded-2xl border border-white/10 transition-all shadow-lg active:scale-95 group">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/></svg>
                <span className="text-[11px] font-black uppercase tracking-widest">Chat Studio</span>
             </button>
          </div>
        </main>

        {/* Right Side: Specialized Settings */}
        <aside className="w-[320px] flex flex-col bg-[#0c0c0c] overflow-y-auto custom-scrollbar">
          <div className="p-6 space-y-8 pb-20">
            <div className="flex items-center justify-between">
              <h2 className="text-[10px] font-black uppercase tracking-[0.25em] text-white/20">Studio Controls</h2>
              <ICONS.Settings className="w-3.5 h-3.5 text-white/10" />
            </div>
            
            {/* Environment & Scene */}
            <div className="space-y-4">
              <label className="text-[9px] font-black uppercase tracking-[0.2em] text-white/20">Environment & Scene</label>
              <div className="bg-white/[0.03] border border-white/10 rounded-3xl p-5 space-y-5">
                <div className="grid grid-cols-2 gap-2">
                  {BACKGROUND_PRESETS.map(preset => (
                    <button 
                      key={preset.id}
                      onClick={() => setState(prev => ({ ...prev, selectedBackgroundPresetId: preset.id }))}
                      className={`p-3 rounded-xl border text-[9px] font-bold text-center leading-tight transition-all ${state.selectedBackgroundPresetId === preset.id ? 'bg-purple-600 border-purple-500 text-white' : 'bg-black/40 border-white/5 text-white/30 hover:text-white/60'}`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <div className="border-t border-white/5 pt-4">
                   <button 
                    onClick={() => backgroundInputRef.current?.click()}
                    className={`w-full py-3 rounded-xl border-2 border-dashed flex items-center justify-center gap-2 transition-all ${state.selectedBackgroundPresetId === 'custom' ? 'border-purple-500 bg-purple-500/10 text-white' : 'border-white/10 hover:border-white/20 text-white/30'}`}
                   >
                     <ICONS.Image className="w-4 h-4" />
                     <span className="text-[10px] font-bold uppercase">Custom BG</span>
                   </button>
                   <input type="file" ref={backgroundInputRef} className="hidden" onChange={(e) => handleFileUpload(e, 'background')} accept="image/*" />
                   {state.customBackgroundImage && (
                     <div className="mt-3 flex items-center gap-2 bg-black/40 p-2 rounded-lg border border-white/5">
                        <img src={state.customBackgroundImage} className="w-8 h-8 rounded object-cover" />
                        <span className="text-[9px] text-white/40 font-bold truncate">Custom Image Loaded</span>
                        <button onClick={() => setState(prev => ({ ...prev, customBackgroundImage: null, selectedBackgroundPresetId: null }))} className="ml-auto text-white/20 hover:text-red-400">
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M6 18L18 6M6 6l12 12"/></svg>
                        </button>
                     </div>
                   )}
                </div>
              </div>
            </div>

            {/* Output Configuration */}
            <div className="bg-white/[0.03] border border-white/10 rounded-3xl overflow-hidden shadow-sm">
               <div className="px-5 py-4 flex items-center justify-between border-b border-white/5">
                 <div className="flex items-center gap-2.5">
                   <ICONS.Camera className="w-4 h-4 text-purple-400" />
                   <span className="text-[11px] font-black uppercase tracking-wider">Asset Config</span>
                 </div>
                 <ICONS.ChevronDown className="w-4 h-4 text-white/20" />
               </div>
               
               <div className="p-5 space-y-6">
                  <div className="space-y-3">
                    <label className="text-[9px] font-black uppercase text-white/20 tracking-widest">Dimension Profile</label>
                    <div className="grid grid-cols-2 gap-2.5">
                      {[
                        { id: AspectRatio.PORTRAIT, label: 'Portrait' },
                        { id: AspectRatio.SQUARE, label: 'Square' },
                        { id: AspectRatio.LANDSCAPE, label: 'Landscape' },
                        { id: AspectRatio.CLASSIC, label: 'Stories' }
                      ].map(item => (
                        <button 
                          key={item.id}
                          onClick={() => setSelectedRatio(item.id)}
                          className={`py-2.5 rounded-xl border text-[10px] font-bold transition-all ${selectedRatio === item.id ? 'border-purple-600 bg-purple-600/10 text-white shadow-[inset_0_0_15px_rgba(168,85,247,0.1)]' : 'border-white/5 bg-white/5 text-white/30 hover:text-white/60 hover:border-white/10'}`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-3">
                    <label className="text-[9px] font-black uppercase text-white/20 tracking-widest">Sequence Count</label>
                    <div className="grid grid-cols-4 gap-2 p-1 bg-black/40 border border-white/5 rounded-xl">
                      {[1, 2, 4, 8].map(num => (
                        <button 
                          key={num}
                          onClick={() => setImageCount(num)}
                          className={`py-1.5 rounded-lg text-[10px] font-black transition-all ${imageCount === num ? 'bg-purple-600 text-white shadow-lg' : 'text-white/20 hover:text-white/40'}`}
                        >
                          {num}
                        </button>
                      ))}
                    </div>
                  </div>
               </div>
            </div>

            {/* Specialized E-commerce Packs */}
            <div className="space-y-3">
              <label className="text-[9px] font-black uppercase tracking-[0.2em] text-white/20">Production Packs</label>
              <div className="bg-gradient-to-br from-white/[0.04] to-transparent border border-white/10 rounded-3xl p-5 space-y-5">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-xl bg-purple-500/10 flex items-center justify-center border border-purple-500/20">
                    <ICONS.Box className="w-4 h-4 text-purple-400" />
                  </div>
                  <div>
                    <h4 className="text-[11px] font-black uppercase tracking-wider">E-commerce Standard</h4>
                    <p className="text-[9px] text-white/30 font-medium">Auto-optimized for storefronts</p>
                  </div>
                </div>
                <div className="flex p-1 bg-black/60 border border-white/5 rounded-xl">
                  {['Off', 'Essential', 'Plus', 'Dynamic'].map(p => (
                    <button 
                      key={p} 
                      onClick={() => setState(prev => ({ ...prev, ecommercePack: p as any }))}
                      className={`flex-1 py-2 rounded-lg text-[9px] font-black uppercase transition-all ${state.ecommercePack === p ? 'bg-white/10 text-white shadow-lg shadow-black/20' : 'text-white/20 hover:text-white/40'}`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Advanced Visualization Controls */}
            <div className="bg-white/[0.02] border border-white/5 rounded-3xl overflow-hidden shadow-inner">
               <div className="px-5 py-4 flex items-center justify-between border-b border-white/5">
                 <div className="flex items-center gap-2.5">
                    <svg className="w-4 h-4 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4"/></svg>
                    <span className="text-[11px] font-black uppercase tracking-wider">Creative Fidelity</span>
                 </div>
                 <ICONS.ChevronDown className="w-4 h-4 text-white/20" />
               </div>
               <div className="p-5 space-y-5">
                  <div className="flex items-center justify-between group cursor-pointer" onClick={() => setState(prev => ({ ...prev, creativeControls: { ...prev.creativeControls, hyperRealism: !prev.creativeControls.hyperRealism } }))}>
                    <div className="flex items-center gap-3">
                       <ICONS.Sparkles className="w-4 h-4 text-white/20 group-hover:text-purple-400 transition-colors" />
                       <span className="text-[11px] font-bold text-white/60 group-hover:text-white transition-colors">Hyper Realism</span>
                    </div>
                    <button 
                      className={`w-9 h-5 rounded-full relative transition-colors ${state.creativeControls.hyperRealism ? 'bg-purple-600 shadow-[0_0_10px_rgba(168,85,247,0.3)]' : 'bg-white/10'}`}
                    >
                      <div className={`absolute top-1 w-3 h-3 bg-white rounded-full transition-all ${state.creativeControls.hyperRealism ? 'right-1' : 'left-1'}`} />
                    </button>
                  </div>
                  <div className="flex items-center justify-between group cursor-pointer" onClick={() => setState(prev => ({ ...prev, creativeControls: { ...prev.creativeControls, cinematicLook: !prev.creativeControls.cinematicLook } }))}>
                    <div className="flex items-center gap-3">
                       <ICONS.Camera className="w-4 h-4 text-white/20 group-hover:text-purple-400 transition-colors" />
                       <span className="text-[11px] font-bold text-white/60 group-hover:text-white transition-colors">Cinematic Glow</span>
                    </div>
                    <button 
                      className={`w-9 h-5 rounded-full relative transition-colors ${state.creativeControls.cinematicLook ? 'bg-purple-600 shadow-[0_0_10px_rgba(168,85,247,0.3)]' : 'bg-white/10'}`}
                    >
                      <div className={`absolute top-1 w-3 h-3 bg-white rounded-full transition-all ${state.creativeControls.cinematicLook ? 'right-1' : 'left-1'}`} />
                    </button>
                  </div>
               </div>
            </div>

            {/* Catalog Color Grading */}
            <div className="space-y-4">
               <label className="text-[9px] font-black uppercase tracking-[0.2em] text-white/20">Color Atmosphere</label>
               <div className="grid grid-cols-2 gap-2.5">
                 {Object.values(ColorGrade).map(grade => (
                    <button 
                      key={grade}
                      onClick={() => setState(prev => ({ ...prev, colorGrade: grade }))}
                      className={`p-3.5 rounded-2xl border text-[10px] font-black text-center leading-tight transition-all active:scale-95 ${state.colorGrade === grade ? 'bg-purple-600 border-purple-500 shadow-xl shadow-purple-600/10 text-white' : 'bg-white/[0.03] border-white/5 text-white/40 hover:text-white/70 hover:border-white/10'}`}
                    >
                      {grade}
                    </button>
                 ))}
               </div>
            </div>
          </div>
        </aside>
      </div>

      {/* Professional Dashboard Footer */}
      <footer className="h-10 border-t border-white/5 bg-[#080808] px-8 flex items-center justify-between text-[9px] font-black text-white/10 uppercase tracking-[0.35em]">
        <div className="flex items-center gap-8">
          <div className="flex items-center gap-2">
            <div className="w-1.5 h-1.5 rounded-full bg-green-500 shadow-[0_0_10px_rgba(34,197,94,0.4)] animate-pulse" />
            <span>RENDER NODE: 12.0.4 - ACTIVE</span>
          </div>
          <span className="text-white/5">|</span>
          <span>COMPUTE SHARD: ECO-PRD-01</span>
        </div>
        <div className="flex items-center gap-6">
          <span className="text-white/40 tracking-normal capitalize font-medium italic opacity-50">Precision engineering for retail brands</span>
          <span className="text-white/5">|</span>
          <span className="flex items-center gap-2 group cursor-help">
            <ICONS.Sparkles className="w-3 h-3 text-purple-500/50 group-hover:text-purple-500 transition-colors" />
            LUMINA v4.9.5 STUDIO
          </span>
        </div>
      </footer>
    </div>
  );
}
