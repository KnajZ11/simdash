/**
 * Сохранённый адрес сервера телеметрии: один текстовый файл в документах
 * приложения. Адрес переживает перезапуск и смену IP ПК, пока его не заменят
 * новым QR.
 */
import { File, Paths } from 'expo-file-system';

const FILE_NAME = 'server-address.txt';

function addressFile(): File {
  return new File(Paths.document, FILE_NAME);
}

/** Читает сохранённый адрес; `null` — его нет или файл не прочитался. */
export async function loadServerUrl(): Promise<string | null> {
  try {
    const file = addressFile();
    if (!file.exists) return null;

    const saved = (await file.text()).trim();
    return saved.length > 0 ? saved : null;
  } catch (error) {
    console.warn('сохранённый адрес сервера не прочитан', error);
    return null;
  }
}

/** Записывает адрес; `null` — стирает сохранённый. */
export async function saveServerUrl(url: string | null): Promise<void> {
  try {
    const file = addressFile();

    if (url === null) {
      if (file.exists) file.delete();
      return;
    }

    if (!file.exists) file.create({ overwrite: true });
    await file.write(url);
  } catch (error) {
    console.warn('адрес сервера не сохранён', error);
  }
}
