import { useStore } from '../store/useStore';
import { ClipboardCheck, RefreshCw } from 'lucide-react';

export default function QuizTab() {
  const {
    quizQuestions, quizAnswers, quizLoading,
    generateQuiz, setQuizAnswer, resetQuiz,
    currentFile,
  } = useStore();

  if (!currentFile) {
    return <div className="text-center text-zinc-500 text-sm mt-10">请先打开一个文件</div>;
  }

  const correctCount = quizQuestions.filter(
    q => quizAnswers[q.id] === q.correctAnswer
  ).length;
  const allAnswered = Object.keys(quizAnswers).length === quizQuestions.length && quizQuestions.length > 0;

  return (
    <div className="p-3 h-full overflow-y-auto">
      {quizQuestions.length === 0 && !quizLoading && (
        <div className="text-center text-zinc-500 mt-10 space-y-3">
          <ClipboardCheck size={28} className="mx-auto opacity-20" />
          <p className="text-sm">暂无测验</p>
          <button
            onClick={generateQuiz}
            className="bg-gradient-to-r from-indigo-500 to-indigo-600 hover:from-indigo-600 hover:to-indigo-700 text-white px-4 py-2 rounded-xl text-sm font-medium transition-all shadow-lg shadow-indigo-500/20"
          >
            📝 从文档生成测验
          </button>
        </div>
      )}

      {quizLoading && (
        <div className="text-center text-zinc-500 text-sm mt-10">
          <div className="w-8 h-8 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          生成测验中...
        </div>
      )}

      <div className="space-y-4">
        {quizQuestions.map((q, idx) => (
          <div key={q.id} className="bg-zinc-800/60 rounded-2xl border border-zinc-700/50 p-4">
            <p className="text-sm font-medium text-zinc-200 mb-3">
              {idx + 1}. {q.question}
            </p>
            <div className="space-y-1.5">
              {q.options.map((opt, oi) => {
                const isSelected = quizAnswers[q.id] === oi;
                const isCorrect = q.correctAnswer === oi;
                const showResult = quizAnswers[q.id] !== undefined;

                let optClass = 'border-zinc-700 bg-zinc-800/50 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200';
                if (showResult && isSelected && isCorrect) optClass = 'border-emerald-500 bg-emerald-500/10 text-emerald-300';
                else if (showResult && isSelected && !isCorrect) optClass = 'border-red-500 bg-red-500/10 text-red-300';
                else if (showResult && isCorrect && !isSelected) optClass = 'border-emerald-500/50 bg-emerald-500/5 text-emerald-400/80';

                return (
                  <button
                    key={oi}
                    onClick={() => !showResult && setQuizAnswer(q.id, oi)}
                    className={`w-full text-left text-sm px-3.5 py-2.5 rounded-xl border transition-all font-medium ${optClass}`}
                  >
                    <span className="mr-2 text-xs opacity-60">
                      {String.fromCharCode(65 + oi)}
                    </span>
                    {opt}
                  </button>
                );
              })}
            </div>
            {quizAnswers[q.id] !== undefined && (
              <div className="mt-2.5 text-xs text-zinc-400 bg-zinc-900/50 rounded-xl p-3 border border-zinc-700/30">
                💡 {q.explanation}
              </div>
            )}
          </div>
        ))}
      </div>

      {allAnswered && (
        <div className="mt-4 p-4 bg-emerald-500/10 rounded-2xl border border-emerald-500/20 text-center">
          <p className="text-sm font-semibold text-emerald-300">
            得分：{correctCount} / {quizQuestions.length}
          </p>
          <div className="w-full bg-zinc-800 rounded-full h-2 mt-2.5 overflow-hidden">
            <div
              className="h-2 rounded-full bg-gradient-to-r from-emerald-500 to-emerald-400 transition-all duration-500"
              style={{ width: `${quizQuestions.length > 0 ? (correctCount / quizQuestions.length) * 100 : 0}%` }}
            />
          </div>
        </div>
      )}

      {quizQuestions.length > 0 && (
        <div className="mt-4 flex gap-2 justify-center">
          <button
            onClick={generateQuiz}
            className="flex items-center gap-1.5 bg-gradient-to-r from-indigo-500 to-indigo-600 hover:from-indigo-600 hover:to-indigo-700 text-white px-4 py-2 rounded-xl text-sm font-medium transition-all shadow-lg shadow-indigo-500/20"
          >
            <RefreshCw size={13} /> 重新生成
          </button>
          <button
            onClick={resetQuiz}
            className="border border-zinc-700 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 px-4 py-2 rounded-xl text-sm transition-all"
          >
            重置答案
          </button>
        </div>
      )}
    </div>
  );
}
