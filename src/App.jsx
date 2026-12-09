import React, { useCallback, useState } from 'react';
import { EXERCISE_MAP } from './modules/exercises/index.js';
import { ExerciseSelectorDashboard } from './components/ExerciseSelectorDashboard.jsx';
import { ModuleWorkspace } from './components/ModuleWorkspace.jsx';

export function App() {
  const [selectedExerciseId, setSelectedExerciseId] = useState(null);
  const [subjectHeightCm, setSubjectHeightCm] = useState(170);
  const [results, setResults] = useState({});

  const handleModuleComplete = useCallback((result) => {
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
}

export default App;
