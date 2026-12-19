using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Text;

internal static class Program
{
    private static int Main()
    {
        try
        {
            Console.OutputEncoding = new UTF8Encoding(false);
        }
        catch
        {
        }
        try
        {
            Console.Title = "SIMDASH Сервер — не закрывайте окно";
        }
        catch
        {
        }

        Console.CancelKeyPress += delegate(object sender, ConsoleCancelEventArgs e)
        {
            // Не закрываем окно сразу: даём серверу дописать лог и выйти самому.
            e.Cancel = true;
        };

        string root = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
        string nodePath = Path.Combine(root, Path.Combine("runtime", "node.exe"));
        string appDir = Path.Combine(root, "app");
        string serverPath = Path.Combine(appDir, "telemetry-server.cjs");

        Console.WriteLine();
        Console.WriteLine("  SIMDASH MV — сервер телеметрии");
        Console.WriteLine("  ----------------------------------------");
        Console.WriteLine();

        if (!File.Exists(nodePath) || !File.Exists(serverPath))
        {
            Console.WriteLine("  Не найдены файлы сервера рядом с SIMDASH-Server.exe.");
            Console.WriteLine("  Распакуйте архив SIMDASH-Server-win64 целиком в папку");
            Console.WriteLine("  и запускайте SIMDASH-Server.exe из неё, а не из архива.");
            Pause();
            return 1;
        }

        Console.WriteLine("  Запускаю сервер…");
        Console.WriteLine("  Откроется браузер со страницей подключения телефона (QR-код).");
        Console.WriteLine("  Приложение SIMDASH MV найдёт сервер само по Wi-Fi или USB-модему.");
        Console.WriteLine("  Если Windows спросит про доступ к сети — нажмите «Разрешить».");
        Console.WriteLine("  Это чёрное окно не закрывайте, пока играете.");
        Console.WriteLine();

        ProcessStartInfo info = new ProcessStartInfo();
        info.FileName = nodePath;
        info.Arguments = "\"" + serverPath + "\" --open-browser";
        info.WorkingDirectory = appDir;
        info.UseShellExecute = false;

        Process process;
        try
        {
            process = Process.Start(info);
        }
        catch (Exception error)
        {
            Console.WriteLine("  Не удалось запустить сервер: " + error.Message);
            Pause();
            return 1;
        }

        if (process == null)
        {
            Console.WriteLine("  Не удалось запустить сервер.");
            Pause();
            return 1;
        }

        process.WaitForExit();
        int code = process.ExitCode;
        process.Dispose();

        if (code != 0)
        {
            Console.WriteLine();
            Console.WriteLine("  Сервер завершился с ошибкой (код " + code + ").");
            Console.WriteLine("  Частая причина — порт 8088 уже занят другой программой.");
            Pause();
        }

        return code;
    }

    private static void Pause()
    {
        if (Console.IsInputRedirected)
        {
            return;
        }

        Console.WriteLine();
        Console.WriteLine("  Нажмите любую клавишу, чтобы закрыть окно…");
        try
        {
            Console.ReadKey(true);
        }
        catch
        {
        }
    }
}
