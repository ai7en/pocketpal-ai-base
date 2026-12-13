import {pick, types, isErrorWithCode, errorCodes} from '@react-native-documents/picker';

import NativeDndText from '../specs/NativeDndText';

/** Lets the user choose a PDF or text file and returns its text. */
export const importStory = async (): Promise<{name: string; text: string} | null> => {
  try {
    const [file] = await pick({type: [types.pdf, types.plainText]});
    if (!NativeDndText) {
      throw new Error('Чтение файлов доступно только на Android.');
    }
    const text = await NativeDndText.extractText(file.uri);
    if (text.trim().length < 50) {
      throw new Error('В файле не нашлось текста. Скан без текстового слоя прочитать нельзя.');
    }
    return {name: (file.name ?? 'Приключение').replace(/\.(pdf|txt)$/i, ''), text};
  } catch (error) {
    if (isErrorWithCode(error) && error.code === errorCodes.OPERATION_CANCELED) {
      return null;
    }
    throw error;
  }
};
