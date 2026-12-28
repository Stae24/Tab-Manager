import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../store/useStore';
import {
    CONTEXT_MENU_ITEM_PADDING_X_DEFAULT,
    CONTEXT_MENU_ITEM_PADDING_Y_DEFAULT,
    CONTEXT_MENU_ITEM_FONT_SIZE_DEFAULT,
    CONTEXT_MENU_ITEM_GAP_DEFAULT,
} from '../constants';

interface ContextMenuProps {
    show: boolean;
    x: number;
    y: number;
    onClose: () => void;
    children: React.ReactNode;
}

/**
 * ContextMenu component that renders outside the scaled container using React Portal.
 * This ensures the menu is positioned relative to the viewport, not the transformed parent.
 */
export const ContextMenu: React.FC<ContextMenuProps> = ({ show, x, y, onClose, children }) => {
    const menuRef = useRef<HTMLDivElement>(null);
    const [position, setPosition] = useState<{ left: number; top?: number; bottom?: number }>({ left: x, top: y });
    const itemPaddingX = useStore((s) => s.appearanceSettings.contextMenuItemPaddingX) ?? CONTEXT_MENU_ITEM_PADDING_X_DEFAULT;
    const itemPaddingY = useStore((s) => s.appearanceSettings.contextMenuItemPaddingY) ?? CONTEXT_MENU_ITEM_PADDING_Y_DEFAULT;
    const itemFontSize = useStore((s) => s.appearanceSettings.contextMenuItemFontSize) ?? CONTEXT_MENU_ITEM_FONT_SIZE_DEFAULT;
    const itemGap = useStore((s) => s.appearanceSettings.contextMenuItemGap) ?? CONTEXT_MENU_ITEM_GAP_DEFAULT;

    useLayoutEffect(() => {
        if (!show || !menuRef.current) return;

        const menu = menuRef.current;
        menu.style.setProperty('--gx-menu-item-px', `${itemPaddingX}px`);
        menu.style.setProperty('--gx-menu-item-py', `${itemPaddingY}px`);
        menu.style.setProperty('--gx-menu-item-font-size', `${itemFontSize}px`);
        menu.style.setProperty('--gx-menu-item-gap', `${itemGap}px`);
        const { width, height } = menu.getBoundingClientRect();
        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;

        const clampedLeft = Math.min(x, viewportWidth - width);
        const wouldOverflowBottom = y + height > viewportHeight;

        setPosition({
            left: wouldOverflowBottom ? x : clampedLeft,
            top: wouldOverflowBottom ? undefined : y,
            bottom: wouldOverflowBottom ? viewportHeight - y : undefined,
        });
    }, [show, x, y, itemPaddingX, itemPaddingY, itemFontSize, itemGap]);

    // Close menu when clicking outside
    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
                onClose();
            }
        };

        if (show) {
            document.addEventListener('mousedown', handleClickOutside);
        }

        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [show, onClose]);

    // Close menu on ESC key
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && show) {
                onClose();
            }
        };

        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [show, onClose]);

    // Close menu when window loses focus
    useEffect(() => {
        const handleWindowBlur = () => {
            if (show) {
                onClose();
            }
        };

        window.addEventListener('blur', handleWindowBlur);
        return () => window.removeEventListener('blur', handleWindowBlur);
    }, [show, onClose]);

    if (!show) return null;

    // Render the menu using React Portal to document.body
    // This ensures it's outside the scaled container and positioned relative to viewport
    return createPortal(
        <div
            ref={menuRef}
            className="gx-context-menu fixed w-36 bg-gx-gray border border-gx-accent/20 rounded shadow-xl z-[10000] p-1 flex flex-col gap-1"
            style={{
                left: position.left,
                ...(position.top !== undefined ? { top: position.top } : {}),
                ...(position.bottom !== undefined ? { bottom: position.bottom } : {}),
            }}
        >
            {children}
        </div>,
        document.body
    );
};
