import React, { createContext, useContext, useState, useCallback } from 'react';
import { CheckCircle2, AlertTriangle, Info, XCircle, X } from 'lucide-react';

const ToastContext = createContext();

export const ToastProvider = ({ children }) => {
  const [toasts, setToasts] = useState([]);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback((messageOrObj, type = 'info', duration = 4000) => {
    const id = Date.now() + Math.random().toString(36).substr(2, 9);
    let messageText = '';
    let toastType = type;
    let toastDuration = duration;

    if (typeof messageOrObj === 'object' && messageOrObj !== null) {
      const { title, message, type: objType, duration: objDuration } = messageOrObj;
      if (title && message) {
        messageText = `${title}: ${message}`;
      } else {
        messageText = message || title || '';
      }
      if (objType) toastType = objType;
      if (objDuration !== undefined) toastDuration = objDuration;
    } else {
      messageText = String(messageOrObj || '');
    }

    setToasts((prev) => [...prev, { id, message: messageText, type: toastType }]);

    if (toastDuration) {
      setTimeout(() => {
        removeToast(id);
      }, toastDuration);
    }
  }, [removeToast]);

  const icons = {
    success: <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />,
    error: <XCircle className="w-5 h-5 text-rose-400 shrink-0" />,
    warning: <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />,
    info: <Info className="w-5 h-5 text-cyan-400 shrink-0" />,
  };

  const borders = {
    success: 'border-emerald-500/40 bg-emerald-950/80 text-emerald-100 shadow-emerald-900/30',
    error: 'border-rose-500/40 bg-rose-950/80 text-rose-100 shadow-rose-900/30',
    warning: 'border-amber-500/40 bg-amber-950/80 text-amber-100 shadow-amber-900/30',
    info: 'border-cyan-500/40 bg-cyan-950/80 text-cyan-100 shadow-cyan-900/30',
  };

  return (
    <ToastContext.Provider value={{ addToast, removeToast }}>
      {children}
      {/* Toast Notification Container */}
      <div className="fixed bottom-5 right-5 z-[9999] flex flex-col space-y-2 max-w-md w-full px-4 pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-center justify-between p-3.5 rounded-xl border backdrop-blur-md shadow-lg transition-all duration-300 transform translate-y-0 ${
              borders[toast.type] || borders.info
            }`}
          >
            <div className="flex items-center space-x-3 pr-2">
              {icons[toast.type] || icons.info}
              <p className="text-xs font-medium leading-relaxed">{toast.message}</p>
            </div>
            <button
              onClick={() => removeToast(toast.id)}
              className="p-1 rounded-lg text-slate-400 hover:text-white transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
};
