import React, { useCallback, useState } from 'react';
import { ExerciseId, ModuleAssessmentResult } from './types/assessment';
import { EXERCISE_MAP } from './modules/exercises';
import { ExerciseSelectorDashboard } from './components/ExerciseSelectorDashboard';
import { ModuleWorkspace } from './components/ModuleWorkspace';

export const App: React.FC = () => {
  const [selectedExerciseId, setSelectedExerciseId] = useState<ExerciseId | null>(null);
  const [subjectHeightCm, setSubjectHeightCm] = useState<number>(170);
  const [results, setResults] = useState<
    Partial<Record<ExerciseId, ModuleAssessmentResult>>
  >({});

  const handleModuleComplete = useCallback((result: ModuleAssessmentResult) => {
    setResults((prev) => ({
      ...prev,
      [result.exerciseId]: result,
    }));
  }, []);

  const selectedModule = selectedExerciseId ? EXERCISE_MAP[selectedExerciseId] : null;

  return (
    <div className="app-root">
      {selectedModule ? (
        <ModuleWorkspace
          moduleConfig={selectedModule}
          subjectHeightCm={subjectHeightCm}
          onSubjectHeightChange={setSubjectHeightCm}
          results={results}
          onModuleComplete={handleModuleComplete}
          onSelectExercise={setSelectedExerciseId}
          onBackToDashboard={() => setSelectedExerciseId(null)}
        />
      ) : (
        <ExerciseSelectorDashboard
          selectedExerciseId={selectedExerciseId}
          results={results}
          subjectHeightCm={subjectHeightCm}
          onSubjectHeightChange={setSubjectHeightCm}
          onSelectExercise={setSelectedExerciseId}
        />
      )}
    </div>
  );
};

export default App;
