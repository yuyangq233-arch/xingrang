import { $, find, modal, toast, LAYERS } from './interface.js';
import { icon } from './icons.js';
import { PRESETS } from './terrain.js';
import { sky } from './space.js';
import { coverTag, chart, atlas, heightPreview } from './atlas.js';
import { glb, heightPNG } from './export3d.js';
import { loadWorld, storeWorld, describeSlot, encode, decode, download, FILE_LIMIT } from './save.js';

function close() {
  $('dialog').close();
}
const warn = (text) => {
  $('warning').textContent = text;
};
function errLine() {
  return '<div id="warning" class="dialog-warning" role="alert"></div>';
}
function filename(w) {
  return '星壤-' + PRESETS[w.preset].name + '-' + w.seed;
}
function yieldFrame() {
  return new Promise((r) => requestAnimationFrame(() => setTimeout(r, 10)));
}
export class Dialogs {
  constructor(app) {
    this.app = app;
    $('closeDialog').onclick = close;
    const d = $('dialog');
    d.addEventListener('click', (e) => {
      const rect = d.getBoundingClientRect();
      if (
        e.target === d &&
        (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)
      )
        close();
    });
    const importWorld = async (file) => {
      if (!file || !app.canEdit()) return;
      try {
        if (file.size > FILE_LIMIT) throw Error('该文件超过星壤的存档大小限制');
        const w = decode(await file.text(), app.grid.count);
        if (!app.canEdit()) return;
        close();
        app.controls.finish();
        app.restore(w);
        toast('已导入星球，可撤销此次载入');
      } catch (error) {
        if ($('warning')) warn(error.message);
        else toast(error.message);
      }
    };
    $('loadFile').onchange = (e) => {
      const [file] = e.target.files;
      e.target.value = '';
      importWorld(file);
    };
    window.addEventListener('dragover', (e) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = app.canEdit() ? 'copy' : 'none';
      if (app.canEdit()) $('stage').classList.add('dropping');
    });
    window.addEventListener('dragleave', (e) => {
      if (!e.relatedTarget) $('stage').classList.remove('dropping');
    });
    window.addEventListener('drop', (e) => {
      e.preventDefault();
      $('stage').classList.remove('dropping');
      const files = e.dataTransfer?.files;
      if (!files?.length) return;
      if (files.length !== 1 || !/[.](xingrang|json)$/i.test(files[0].name)) {
        toast('请拖入一个 .xingrang 星球存档');
        return;
      }
      importWorld(files[0]);
    });
  }
  worlds() {
    const a = this.app;
    if (!a.canEdit()) return;
    modal(
      '选择星球',
      `
      <div class="world-grid">${PRESETS.map(
        (p, i) => `<button data-preset="${i}" aria-label="${p.name}，${p.kind}">
        <i>${icon('check', 16)}</i>${coverTag(i)}<strong>${p.name}</strong><span>${p.kind}</span></button>`
      ).join('')}</div>
      <p id="worldDesc"></p>
      <div class="entry-line">
        <label for="seed">世界种子</label>
        <input id="seed" type="text" maxlength="9" inputmode="numeric" autocomplete="off" pattern="[0-9]*">
        <button class="secondary" id="randomSeed">${icon('shuffle', 17)}随机</button>
      </div>
      ${errLine()}
      <div class="dialog-actions"><button id="origin" class="secondary">恢复原貌</button><button id="generate" class="primary">生成星球 ${icon('right', 15)}</button></div>
      `,
      'world-list'
    );
    let chosen;
    const select = (idx, seed) => {
      chosen = idx;
      const p = PRESETS[idx];
      $('seed').value = String(seed ?? p.seed);
      $('worldDesc').textContent = p.desc + '。同一种子会生成相同地形。';
      find('[data-preset]').forEach((b) =>
        b.setAttribute('aria-pressed', String(Number(b.dataset.preset) === idx))
      );
      warn('');
    };
    select(a.world.preset, a.world.seed);
    find('[data-preset]').forEach((b) => (b.onclick = () => select(Number(b.dataset.preset))));
    $('randomSeed').onclick = () => {
      $('seed').value = String(Math.floor(Math.random() * 1e9));
    };
    $('origin').onclick = () => {
      close();
      a.generate(a.world.preset, a.world.seed);
    };
    $('generate').onclick = () => {
      if (!/^\d{1,9}$/.test($('seed').value.trim())) {
        warn('请输入 1 至 9 位数字作为种子。');
        return;
      }
      const seed = Number($('seed').value);
      close();
      a.generate(chosen, seed);
    };
  }
  archive(message = '') {
    const a = this.app;
    if (!a.canEdit()) return;
    let writable = true;
    try {
      localStorage.getItem('xingrang.1.auto');
    } catch {
      writable = false;
    }
    const note = writable
      ? '改造后会自动续存。也可以将 .xingrang 文件直接拖到星球上载入。'
      : '当前浏览器限制了本地存储，请使用文件导入和导出。';
    modal(
      '本地存档',
      `<p>${note}</p>
    <div class="slots">
    ${[1, 2, 3]
      .map((i) => {
        const data = describeSlot(i);
        return `<div class="slot">
        <div><strong>${i}　${data ? data.name + ' · ' + data.seed : '空存档'}</strong>${data ? `<small>${data.time}</small>` : ''}</div>
        <button class="secondary" data-read="${i}" ${data ? '' : 'disabled'}>载入</button>
        <button class="secondary" data-store="${i}" ${writable ? '' : 'disabled'}>${data ? '覆盖' : '保存'}</button></div>`;
      })
      .join('')}</div>
    <div class="file-actions"><button class="secondary" id="import">${icon('upload', 16)}导入文件</button><button class="primary" id="export">${icon('download', 16)}导出文件</button></div>
    ${errLine()}
    <hr><p>存档保留高度、环境参数和视角。更换浏览器、移动应用或清理浏览数据前，请将珍藏的星球导出为 <b>.xingrang</b> 文件。</p>`
    );
    if (message) warn(message);
    find('[data-store]').forEach(
      (b) =>
        (b.onclick = () => {
          const i = Number(b.dataset.store);
          if (describeSlot(i) && !b.dataset.sure) {
            b.textContent = '确认覆盖';
            b.dataset.sure = '1';
            setTimeout(() => {
              delete b.dataset.sure;
              b.textContent = '覆盖';
            }, 3600);
            return;
          }
          try {
            storeWorld(i, a.world, a.pose());
            this.archive('已保存到存档 ' + i + '。');
          } catch {
            warn('浏览器的存储空间不足，请改用文件导出。');
          }
        })
    );
    find('[data-read]').forEach(
      (b) =>
        (b.onclick = () => {
          try {
            const w = loadWorld(Number(b.dataset.read), a.grid.count);
            if (!w) throw Error('存档不存在。');
            close();
            a.restore(w);
            toast('已载入星球，可撤销此次载入');
          } catch (error) {
            warn(error.message);
          }
        })
    );
    $('export').onclick = () => {
      const blob = new Blob([encode(a.world, a.pose())], { type: 'application/json' });
      download(blob, filename(a.world) + '.xingrang');
      warn('已请求浏览器保存星球文件。');
    };
    $('import').onclick = () => $('loadFile').click();
  }
  photo() {
    const a = this.app;
    if (a.comparing || a.engine.busy || a.locked) {
      toast('请等待演算完成或退出对比后再拍照');
      return;
    }
    modal(
      '导出星球',
      `
      <canvas id="exportPreview" width="768" height="440"></canvas>
      <div class="options-grid"><button data-format="photo" aria-pressed="true">${icon('camera', 22)}星球写真<span>2,048 × 2,048 · PNG</span></button>
      <button data-format="atlas" aria-pressed="false">${icon('map', 22)}全球地图<span>2,720 × 1,602 · PNG</span></button>
      <button data-format="glb" aria-pressed="false">${icon('cube', 22)}三维模型<span>三角网格与贴图 · GLB</span></button>
      <button data-format="height" aria-pressed="false">${icon('height', 22)}地形高度图<span>2,048 × 1,024 · 16 位 PNG</span></button></div>
      <p id="photoStatus"></p>
      <div class="dialog-actions"><button class="secondary" id="closePhoto">返回</button><button class="primary" id="savePhoto">${icon('download', 16)}保存图片</button></div>`,
      'export-modal'
    );
    const preview = $('exportPreview'),
      ctx = preview.getContext('2d');
    const pic = document.createElement('canvas');
    let current = 'photo',
      map = null,
      gray = null,
      texture = null;
    const renderPic = (size) => {
      pic.width = pic.height = size;
      const c = pic.getContext('2d');
      sky(pic, size, size, 1);
      a.view.renderPhoto(c, size, a.view.clock, a.config, Math.max(1, a.orbit.zoom));
    };
    const choose = (type) => {
      current = type;
      find('[data-format]').forEach((b) =>
        b.setAttribute('aria-pressed', String(b.dataset.format === type))
      );
      ctx.fillStyle = '#040b14';
      ctx.fillRect(0, 0, 768, 440);
      $('savePhoto').innerHTML = icon('download', 16) + (type === 'glb' ? '保存模型' : '保存图片');
      if (type === 'photo') {
        if (pic.width !== 640) renderPic(640);
        ctx.drawImage(pic, 164, 0, 440, 440);
        $('photoStatus').textContent = '按当前角度和图层拍摄，自动隐藏操作界面。放大时保留局部特写。';
      } else if (type === 'glb') {
        if (!texture) texture = atlas(a.grid, a.world, a.state, a.config.layer, 768);
        ctx.drawImage(texture, 0, 28, 768, 384);
        $('photoStatus').textContent =
          '上方为展开的贴图。模型保留地表起伏，含 154,880 个三角面和当前图层贴图，不含大气与云层。';
      } else if (type === 'height') {
        if (!gray) gray = heightPreview(a.grid, a.world);
        ctx.drawImage(gray, 0, 28, 768, 384);
        $('photoStatus').textContent =
          '原始地形含海床，北向上。黑色为 −11,000 m，白色为 +10,000 m。当前海平面为 ' +
          Math.round(a.world.env.sea * 1000) +
          ' m。';
      } else {
        if (!map) map = chart(a.grid, a.world, a.state, a.config.layer, 768);
        ctx.drawImage(map, 10, 0, 748, 440);
        $('photoStatus').textContent =
          '将当前的「' + LAYERS[a.config.layer] + '」图层展开为全球地图，附经纬线和行星数据。';
      }
    };
    choose('photo');
    find('[data-format]').forEach((b) => (b.onclick = () => choose(b.dataset.format)));
    $('closePhoto').onclick = close;
    $('savePhoto').onclick = async () => {
      const button = $('savePhoto'),
        mode = current;
      button.disabled = true;
      button.textContent = '正在绘制…';
      try {
        await yieldFrame();
        let data, ext;
        if (mode === 'glb') {
          const texture = atlas(a.grid, a.world, a.state, a.config.layer, 4096);
          const jpeg = await new Promise((resolve) => texture.toBlob(resolve, 'image/jpeg', 0.943));
          data = glb(
            a.grid,
            a.world,
            a.state,
            new Uint8Array(await jpeg.arrayBuffer()),
            LAYERS[a.config.layer]
          );
          ext = '-' + LAYERS[a.config.layer] + '.glb';
        } else if (mode === 'height') {
          data = await heightPNG(a.grid, a.world);
          ext = '-高度16.png';
        } else {
          if (mode === 'photo') renderPic(2048);
          const canvas = mode === 'photo' ? pic : chart(a.grid, a.world, a.state, a.config.layer);
          data = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
          ext = '-' + LAYERS[a.config.layer] + (mode === 'atlas' ? '-地图' : '-写真') + '.png';
        }
        if (!data) throw Error('导出时图形资源不足');
        download(data, filename(a.world) + ext);
        close();
        toast('已生成' + (mode === 'glb' ? '三维模型' : '图片'));
      } catch (err) {
        if ($('photoStatus')) $('photoStatus').textContent = err.message;
      } finally {
        button.disabled = false;
        button.textContent = '保存图片';
        a.invalidate();
      }
    };
  }
  menu() {
    const items = [
      ['home', '归位'],
      ['spin', '自转'],
      ['clouds', '云层'],
      ['diurnal', '昼夜'],
      ['compare', '对比'],
      ['archives', '存档'],
      ['photo', '拍照'],
      ['clean', '沉浸'],
      ['full', '全屏'],
      ['help', '帮助'],
      ['minus', '缩小'],
      ['plus', '放大'],
    ];
    modal(
      '视图与文件',
      `<div class="menu-grid">${items
        .map(([key, title]) => {
          const old = $(key);
          return `<button data-trigger="${key}" aria-pressed="${old.getAttribute('aria-pressed') === 'true'}" ${old.disabled ? 'disabled' : ''}>${old.querySelector('svg').outerHTML}${title}</button>`;
        })
        .join('')}</div>`
    );
    find('[data-trigger]').forEach(
      (b) =>
        (b.onclick = () => {
          close();
          $(b.dataset.trigger).click();
        })
    );
  }
  help() {
    const { view, grid } = this.app;
    modal(
      '星壤操作指南',
      `
      <h3>试着给海岸加一道山脉</h3>
      <p>先单击靠海的绿地放置探针。选「抬升」，在附近画一道长山脊。等右侧数据更新后，切到「降水」，按 <b>B</b> 拖动分界线，观察迎风和背风两侧的变化。</p>
      <hr>
      <h3>让河流自己找路</h3>
      <p>在「水系」视图单击内陆，再选「追踪水路」。金色区域表示上游集水区，金线沿下游延伸。抬高河谷或用「陨击」砸出盆地，积水有机会形成湖泊。「模拟侵蚀」按坡度与流量冲刷河床，并在下游沉积泥沙。</p>
      <p>用「风雨剖面」查看山脉两侧的雨量。移动曲线上的读数线，星球上的金点会跟着走。陆地受扰后会逐步复绿，点击行星监测右侧的「演替中」可直接跳到稳定状态。</p>
      <div class="commands">
        <span>旋转与缩放</span><span>拖动 / 滚轮 / 双指捏合</span>
        <span>编辑时旋转</span><span>右键拖动或双指拖动</span>
        <span>切换六种工具</span><span><kbd>1</kbd> 至 <kbd>6</kbd></span>
        <span>调节笔刷半径</span><span><kbd>[</kbd> <kbd>]</kbd></span>
        <span>撤销 / 重做</span><span><kbd>Ctrl Z</kbd> / <kbd>Ctrl Y</kbd></span>
        <span>上次改造前后对比</span><span><kbd>B</kbd></span>
        <span>镜头归位 / 云层 / 自转</span><span><kbd>R</kbd> <kbd>C</kbd> <kbd>空格</kbd></span>
        <span>沉浸 / 全屏 / 拍照</span><span><kbd>H</kbd> <kbd>F</kbd> <kbd>P</kbd></span>
        <span>本地存档 / 返回</span><span><kbd>Ctrl S</kbd> <kbd>Esc</kbd></span>
      </div>
      <details><summary>气候和水系是怎样生成的</summary>
      <p>模型在 ${grid.count.toLocaleString('en-US')} 个相连的球面单元上进行稳态估算。风从海洋带来水汽，爬坡时更容易降水。海拔、纬度、季节与海陆位置共同影响温度。生长条件由热量、降水、邻近水源和坡度共同决定。</p>
      <p>最大连通低地是海洋。内陆洼地根据汇流与蒸发蓄水，蓄满后溢流。季节按北半球命名，降水量是当前季节条件的年化值。地形起伏经过视觉放大，数值按类地尺度估算，适合探索因果关系。</p>
      </details>
      <details><summary>视图与离线数据</summary>
      <p>云层、自转、昼夜只控制画面。切换分析图层时云层会暂时隐藏。探针旁的差值以放置探针那一刻为准，植被差值以百分点计。笔刷半径按球心角表示。</p>
      <p>每笔编辑都会创建一个撤销点，最多保留 32 次。存档保留环境与高度，载入时直接计算稳定植被。地图和模型使用平衡状态，写真记录拍摄时的画面。所有生成与计算均在本机完成。</p>
      </details>
      <hr><p>星壤 1.0　·　${view.software ? '兼容绘制模式' : 'WebGL 2'}　·　离线运行</p>`
    );
  }
}
