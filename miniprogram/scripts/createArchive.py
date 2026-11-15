from pathlib import Path
import sys
import zipfile

deliveryPath = Path(sys.argv[1])
archivePath = Path(sys.argv[2])
excludedNames = {'.DS_Store', '交付包校验.txt', '源码压缩包校验.txt', 'node_modules', '__pycache__', '.git', '.cache', 'project.private.config.json', '.env'}

with zipfile.ZipFile(archivePath, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
    for directoryName in ['微信小程序源码', '说明', '预览', 'preview', '验证']:
        for filePath in sorted((deliveryPath / directoryName).rglob('*')):
            relativeParts = filePath.relative_to(deliveryPath).parts
            excluded = any(part in excludedNames or part.startswith('.env.') and part != '.env.example' for part in relativeParts)
            if filePath.is_file() and not excluded:
                archive.write(filePath, filePath.relative_to(deliveryPath).as_posix())
    for filePath in sorted(deliveryPath.glob('*.html')):
        archive.write(filePath, filePath.relative_to(deliveryPath).as_posix())
    for fileName in ['设计规范.md', '验收记录.md', '验收覆盖.json']:
        filePath = deliveryPath / fileName
        if filePath.is_file():
            archive.write(filePath, fileName)
