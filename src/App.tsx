import React, { useState, useEffect } from 'react';
import { AlertTriangle, LoaderCircle, RefreshCw } from 'lucide-react';
import { AppScreen, ViewMode, type CourseTrack, type QuizModule } from './types/engine';
import { AppShell } from './components/AppShell';
import { ExploreView } from './components/ExploreView';
import { LearnView } from './components/LearnView';
import { CheckView } from './components/CheckView';
import { CreditsView } from './components/CreditsView';
import { EngineInfoModal } from './components/EngineInfoModal';
import { useShellChrome } from './components/ShellChrome';
import { loadProductionData } from './data/loadProductionData';
import { modelRegistry, modelsById, modelsByLabel } from './data/modelRegistry';
import { parseHash, resolveLearn } from './routes/route.mjs';
import { navigate, useRoute, type Route } from './routes/useRoute';
import { useTheme } from './theme/useTheme';

/** The model the address opens: #/explore?model=<id>, or the older ?model=<id> before the hash. */
const addressedModel = (route: Route) => (route.view === 'explore' && route.model ? modelsById[route.model] : undefined);
const requestedModelName = () => (addressedModel(parseHash(location.hash)) ?? modelsById[new URLSearchParams(location.search).get('model') || ''])?.label;

/** A view someone shared (src/viewer/core/shared-view.mjs), waiting for its model to load. `key` tells one opening of a link from the next. */
export type PendingSharedView = { modelId: string; query: string; key: number };

export default function App() {
  const route = useRoute();
  const activeView: AppScreen = route.view;
  const { theme, toggle: toggleTheme } = useTheme();
  const [isInfoModalOpen, setIsInfoModalOpen] = useState<boolean>(false);
  const [activeModelName, setActiveModelName] = useState<string>(() => requestedModelName() || 'Detailed operating cylinder');
  const [isExploreViewerOpen, setIsExploreViewerOpen] = useState<boolean>(() => Boolean(requestedModelName()));
  const { exploreFullPage: isExploreFullPage, setExploreFullPage: setIsExploreFullPage } = useShellChrome();
  const [tracks, setTracks] = useState<CourseTrack[]>([]);
  const [quizModules, setQuizModules] = useState<QuizModule[]>([]);
  const [loadError, setLoadError] = useState<string>('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [quizLessonId, setQuizLessonId] = useState<string>();
  const [sharedView, setSharedView] = useState<PendingSharedView>();

  const availableModels = modelRegistry.map((model) => model.label);

  useEffect(() => {
    let current = true;
    setLoadError('');
    loadProductionData()
      .then((data) => {
        if (!current) return;
        setTracks(data.tracks);
        setQuizModules(data.quizModules);
      })
      .catch((error: unknown) => {
        if (current) setLoadError(error instanceof Error ? error.message : 'The curriculum could not be loaded.');
      });
    return () => { current = false; };
  }, [loadAttempt]);

  // A link to a model (and perhaps a view of it) opens that model. Its view goes to the viewer, and the address keeps only the model, so a
  // reload later shows the model as it is then, not the view the link once carried.
  const addressed = addressedModel(route);
  const sharedQuery = route.view === 'explore' ? route.shared : undefined;
  useEffect(() => {
    if (!addressed) return;
    setActiveModelName(addressed.label);
    setIsExploreViewerOpen(true);
    if (sharedQuery) {
      setSharedView({ modelId: addressed.id, query: sharedQuery, key: Date.now() });
      navigate({ view: 'explore', model: addressed.id }, { replace: true });
    }
  }, [addressed?.id, sharedQuery]);

  // The address follows the open model, so every model can be bookmarked and shared. replace: opening a model adds no Back press.
  useEffect(() => {
    if (activeView !== 'explore' || sharedQuery) return;
    const model = isExploreViewerOpen ? modelsByLabel[activeModelName]?.id : undefined;
    navigate(model ? { view: 'explore', model } : { view: 'explore' }, { replace: true });
  }, [activeView, isExploreViewerOpen, activeModelName]);

  // Escape exits the in-app full-page layout. Browser fullscreen has its own native Escape handling.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isExploreFullPage && !document.fullscreenElement) {
        setIsExploreFullPage(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isExploreFullPage]);

  // Determine top header subtitle based on active screen (matching screenshots)
  const getHeaderSubtitle = () => {
    switch (activeView) {
      case 'explore':
        return isExploreViewerOpen
          ? modelsByLabel[activeModelName]?.headerLabel ?? `GTSIO-520-H · ${activeModelName}`
          : 'GTSIO-520-H · MODEL LIBRARY';
      case 'learn':
        return 'GTSIO-520-H · GUIDED LESSONS';
      case 'check':
        return 'GTSIO-520-H · KNOWLEDGE CHECK';
      case 'credits':
        return 'GTSIO-520-H · CREDITS';
      default:
        return 'GTSIO-520-H';
    }
  };

  const handleViewChange = (view: ViewMode) => {
    setIsExploreFullPage(false);
    setIsExploreViewerOpen(false);
    setQuizLessonId(undefined);
    navigate({ view }, { replace: true });
  };

  // Lesson steps bring their own bottom bar, so the app's tab bar steps aside while one is open.
  const isLessonStepOpen = Boolean(resolveLearn(tracks, route).lesson);

  const curriculumState = loadError ? (
    <div className="flex h-full items-center justify-center bg-canvas p-6 text-slate-200">
      <div className="max-w-sm rounded-2xl border border-rose-500/30 bg-rose-950/20 p-5 text-center">
        <AlertTriangle className="mx-auto h-7 w-7 text-rose-300" />
        <h2 className="mt-3 font-bold text-white">Curriculum unavailable</h2>
        <p className="mt-2 text-xs leading-relaxed text-slate-300">{loadError}</p>
        <button onClick={() => setLoadAttempt((attempt) => attempt + 1)} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-teal-400 px-4 py-2 text-xs font-bold text-slate-950"><RefreshCw className="h-4 w-4" />Try again</button>
      </div>
    </div>
  ) : (
    <div className="flex h-full items-center justify-center bg-canvas text-teal-300"><LoaderCircle className="mr-2 h-5 w-5 animate-spin" /><span className="text-sm">Loading published curriculum…</span></div>
  );

  return (
    <>
      <AppShell
        activeView={activeView}
        onViewChange={handleViewChange}
        theme={theme}
        onToggleTheme={toggleTheme}
        subtitle={getHeaderSubtitle()}
        onOpenInfoModal={() => setIsInfoModalOpen(true)}
        activeModelName={activeModelName}
        showModelPicker={isExploreViewerOpen}
        modelDisplayName={(label) => modelsByLabel[label]?.shortLabel ?? label}
        onSelectModel={(model) => {
          setActiveModelName(model);
          setIsExploreViewerOpen(true);
        }}
        availableModels={availableModels}
        isLessonStepOpen={isLessonStepOpen}
      >
        {activeView === 'explore' && (
          <ExploreView
            activeModelName={activeModelName}
            isViewerOpen={isExploreViewerOpen}
            sharedView={sharedView}
            onSelectModel={(model) => {
              setActiveModelName(model);
              setIsExploreViewerOpen(true);
            }}
          />
        )}
        {activeView === 'learn' && (tracks.length ? (
          <LearnView
            tracks={tracks}
            onTakeLessonQuiz={(lessonId) => {
              setQuizLessonId(lessonId);
              navigate({ view: 'check' });
            }}
            onSwitchToExploreModel={(modelName) => {
              if (availableModels.includes(modelName)) setActiveModelName(modelName);
              setIsExploreFullPage(false);
              setIsExploreViewerOpen(true);
              navigate({ view: 'explore' }, { replace: true });
            }}
          />
        ) : curriculumState)}
        {activeView === 'check' && (quizModules.length ? <CheckView modules={quizModules} focusLessonId={quizLessonId} /> : curriculumState)}
        {activeView === 'credits' && <CreditsView />}
      </AppShell>

      <EngineInfoModal
        isOpen={isInfoModalOpen}
        onClose={() => setIsInfoModalOpen(false)}
        onOpenCredits={() => {
          setIsInfoModalOpen(false);
          navigate({ view: 'credits' });
        }}
      />
    </>
  );
}
