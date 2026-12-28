import { describe, it, expect, vi, afterEach } from 'vitest';
import { downloadTextFile, copyTextToClipboard, readTextFile } from '../transferFiles';
import { MAX_TRANSFER_BYTES } from '../transferFormat';

describe('transferFiles', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('downloadTextFile', () => {
    it('creates a blob download link, clicks it, and cleans up', async () => {
      const createObjectURL = vi.fn().mockReturnValue('blob:test-url');
      const revokeObjectURL = vi.fn();
      vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL });

      const clicked: { download: string; href: string; display: string }[] = [];
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
        clicked.push({ download: this.download, href: this.href, display: this.style.display });
      });

      downloadTextFile('{"ok":true}', 'export.tabmanager.json', 'application/json');

      expect(createObjectURL).toHaveBeenCalledTimes(1);
      const blob = createObjectURL.mock.calls[0][0] as Blob;
      expect(blob.type).toBe('application/json;charset=utf-8');
      expect(blob.size).toBe('{"ok":true}'.length);

      expect(clicked).toEqual([
        { download: 'export.tabmanager.json', href: 'blob:test-url', display: 'none' },
      ]);
      expect(document.querySelector('a')).toBeNull();
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:test-url');
    });
  });

  describe('copyTextToClipboard', () => {
    it('returns false when clipboard API is unavailable', async () => {
      vi.stubGlobal('navigator', { ...navigator, clipboard: undefined });

      await expect(copyTextToClipboard('hello')).resolves.toBe(false);
    });

    it('returns true when the text is copied', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });

      await expect(copyTextToClipboard('hello')).resolves.toBe(true);
      expect(writeText).toHaveBeenCalledWith('hello');
    });

    it('returns false when the clipboard write rejects', async () => {
      const writeText = vi.fn().mockRejectedValue(new Error('denied'));
      vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });

      await expect(copyTextToClipboard('hello')).resolves.toBe(false);
    });
  });

  describe('readTextFile', () => {
    it('rejects files larger than the transfer limit', async () => {
      const file = {
        size: MAX_TRANSFER_BYTES + 1,
        text: vi.fn(),
      } as unknown as File;

      await expect(readTextFile(file)).rejects.toThrow('too-large');
      expect(file.text).not.toHaveBeenCalled();
    });

    it('reads text via File.text when available', async () => {
      const text = vi.fn().mockResolvedValue('file contents');
      const file = { size: 13, text } as unknown as File;

      await expect(readTextFile(file)).resolves.toBe('file contents');
      expect(text).toHaveBeenCalledTimes(1);
    });

    it('falls back to FileReader when File.text is missing', async () => {
      class MockFileReader {
        result: string | null = null;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        readAsText = vi.fn(() => {
          this.result = 'reader contents';
          this.onload?.();
        });
      }
      vi.stubGlobal('FileReader', MockFileReader);

      const file = { size: 15 } as unknown as File;

      await expect(readTextFile(file)).resolves.toBe('reader contents');
    });

    it('rejects when FileReader errors', async () => {
      class MockFileReader {
        result: string | null = null;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        readAsText = vi.fn(() => {
          this.onerror?.();
        });
      }
      vi.stubGlobal('FileReader', MockFileReader);

      const file = { size: 15 } as unknown as File;

      await expect(readTextFile(file)).rejects.toThrow('read-failed');
    });
  });
});
