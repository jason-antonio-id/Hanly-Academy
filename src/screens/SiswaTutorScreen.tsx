import React from 'react';
import { StudentAiGate } from '../components/ai/StudentAiGate';
import { AiChatView } from '../components/chat/AiChatView';

export const SiswaTutorScreen: React.FC = () => {
  return (
    <div className="flex-1 min-h-0 h-full w-full flex flex-col">
      <StudentAiGate feature="tutor" featureTitle="Tutor Xiao Bao">
        {(ctx) => (
          <AiChatView
            role="siswa"
            ownerId={ctx.studentId}
            pseudonymId={ctx.pseudonymId}
            defaultClassId={ctx.classId}
            defaultHskLevel={ctx.hskLevel}
          />
        )}
      </StudentAiGate>
    </div>
  );
};
