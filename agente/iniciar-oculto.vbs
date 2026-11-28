' Inicia o agente impressor sem janela (oculto). Atalho fica na pasta Inicializar do Windows.
Set sh = CreateObject("WScript.Shell")
Set fs = CreateObject("Scripting.FileSystemObject")
pasta = fs.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = pasta
node = "node"
If fs.FileExists("C:\Program Files\nodejs\node.exe") Then node = """C:\Program Files\nodejs\node.exe"""
sh.Run node & " """ & pasta & "\agente.js""", 0, False
