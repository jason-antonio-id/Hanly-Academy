import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Sheet } from '../ui';
import { AiDiagnosticsPanel } from './AiDiagnosticsPanel';

export const AiDebugOverlay: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const enabled = new URLSearchParams(location.search).get('debug') === 'ai';

  if (!enabled) return null;

  const handleClose = () => {
    const params = new URLSearchParams(location.search);
    params.delete('debug');
    const search = params.toString();
    navigate(`${location.pathname}${search ? `?${search}` : ''}`, { replace: true });
  };

  return (
    <Sheet isOpen={enabled} onClose={handleClose} title="Diagnostik AI (?debug=ai)">
      <AiDiagnosticsPanel />
    </Sheet>
  );
};
