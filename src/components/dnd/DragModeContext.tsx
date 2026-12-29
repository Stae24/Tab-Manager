import React, { createContext, useContext } from 'react';

interface DragModeValue {
  isPointerDragging: boolean;
}

const DragModeContext = createContext<DragModeValue>({ isPointerDragging: false });

export const DragModeProvider: React.FC<{ isPointerDragging: boolean; children: React.ReactNode }> = ({
  isPointerDragging,
  children,
}) => (
  <DragModeContext.Provider value={{ isPointerDragging }}>
    {children}
  </DragModeContext.Provider>
);

export const useDragMode = (): DragModeValue => useContext(DragModeContext);
