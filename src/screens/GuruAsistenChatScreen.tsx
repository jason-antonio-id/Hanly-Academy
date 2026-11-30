import React from 'react';
import { AiChatView } from '../components/chat/AiChatView';
import { useAuth } from '../context/AuthContext';
import { useDb } from '../store/db';

export const GuruAsistenChatScreen: React.FC = () => {
  const { user } = useAuth();
  const { db } = useDb();
  const teacherId = user?.teacherId || user?.id || 'tea-1';

  return (
    <div className="flex-1 min-h-0 h-full w-full flex flex-col">
      <AiChatView
        role="guru"
        ownerId={teacherId}
        pseudonymId={teacherId}
        defaultClassId={db.classes[0]?.id || ''}
        defaultHskLevel={db.classes[0]?.level || 'HSK 4'}
      />
    </div>
  );
};
