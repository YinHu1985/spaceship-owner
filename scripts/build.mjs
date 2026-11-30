import { mkdir, cp, rm } from 'node:fs/promises';
await rm('dist', {recursive:true, force:true});
await mkdir('dist', {recursive:true});
for (const name of ['index.html', 'styles.css', 'src']) await cp(name, `dist/${name}`, {recursive:true});
console.log('静态构建完成：dist/。没有上传或部署。');
