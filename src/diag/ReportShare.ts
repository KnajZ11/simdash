/**
 * ReportShare: сохраняет текст диагностики в `report-latest.txt` и открывает
 * системное меню «Поделиться». На Android — через expo-sharing (файл),
 * если меню недоступно или это web — через React Native Share с текстом.
 */
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform, Share } from 'react-native';

import { REPORT_FILE_NAME } from './diagnostics';

export type ShareReportResult = {
  ok: boolean;
  shared: boolean;
  path?: string;
  error?: string;
};

function reportFile(): File {
  return new File(Paths.document, REPORT_FILE_NAME);
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Пишет `report-latest.txt` в документы приложения и возвращает file:// URI. */
export async function saveReport(text: string): Promise<string> {
  const file = reportFile();
  if (file.exists) file.delete();
  file.create({ overwrite: true });
  await file.write(text);
  return file.uri;
}

/** Убирает сохранённый отчёт при очистке диагностики. */
export async function clearReportFile(): Promise<void> {
  try {
    const file = reportFile();
    if (file.exists) file.delete();
  } catch (error) {
    console.warn('файл отчёта не удалён', error);
  }
}

export async function shareReport(text: string): Promise<ShareReportResult> {
  let uri: string | undefined;
  let saveError: string | undefined;

  try {
    uri = await saveReport(text);
  } catch (error) {
    saveError = errorText(error);
    console.warn('отчёт диагностики не сохранён', error);
  }

  if (Platform.OS !== 'web' && saveError) {
    return { ok: false, shared: false, error: saveError };
  }

  try {
    if (Platform.OS === 'web') {
      const shared = await Promise.race([
        Share.share({ title: REPORT_FILE_NAME, message: text }).then(() => true),
        new Promise<boolean>((resolve) => {
          setTimeout(() => resolve(false), 5000);
        }),
      ]);
      if (!shared) {
        return {
          ok: false,
          shared: false,
          path: uri,
          error: 'браузер не открыл системное меню «Поделиться»',
        };
      }
      return { ok: true, shared: true, path: uri };
    }

    if (uri) {
      const available = await Sharing.isAvailableAsync();
      if (available) {
        await Sharing.shareAsync(uri, {
          mimeType: 'text/plain',
          dialogTitle: 'Отчёт диагностики SIMDASH MV',
          UTI: 'public.plain-text',
        });
        return { ok: true, shared: true, path: uri };
      }
    }

    await Share.share({ title: REPORT_FILE_NAME, message: text });
    return { ok: true, shared: true, path: uri };
  } catch (error) {
    return { ok: false, shared: false, path: uri, error: errorText(error) };
  }
}
