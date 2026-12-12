import {assets as chat} from '../dist/assets.mjs';
import {assets as m} from '../manager-sidecar/dist/assets.mjs';
import {connected} from './desk.mjs';
const manager={
 '/index.html':m['/index.html'].replaceAll('/mark.svg','/manager.svg').replace('/style.css','/manager.css')
  .replace('Monitor public GitHub Actions metadata. Private repos, edits and automatic fixes are out of scope.','Watch public workflows or a private repository explicitly configured by the owner.')
  .replace('Public repository','GitHub repository').replace('Manager owner token','Friday owner token'),
 '/manager-ui.mjs':m['/manager-ui.mjs'].replace('friday-manager-owner','friday-owner-session').replace('a public file','a repository file').replace('a public repository','a repository'),
 '/manager.css':m['/style.css'],'/manager.svg':m['/mark.svg']
};
const pages={...chat,
 '/index.html':chat['/index.html'].replace('</nav>','<a href="/manager">Manager</a></nav>')
  .replaceAll('Claude','Friday').replace('your Anthropic API key','an API key')
  .replace('will go to Anthropic','will go to <strong id="route-name"></strong>').replace('Send to Anthropic','Confirm send')
  .replace('<aside class="sidebar">','<aside class="sidebar"><section id="briefing" hidden><div class="folio">PROJECT BRIEF</div><p class="hint">Review a snapshot of your watches. Adding it to a prompt does not send it.</p><button id="read-brief" type="button" class="smalllink">Read briefing</button><div id="brief-items"></div></section>'),
 '/app.mjs':chat['/app.mjs'].replaceAll('Claude','Friday').replaceAll('Anthropic','the selected provider')
  .replace('scope.pending={prompt,items,history};', 'scope.pending={prompt,items,history,modelRoute:scope.status.modelRoute};$("route-name").textContent=scope.pending.modelRoute;')
  .replace('history,consent:true','history,modelRoute:p.modelRoute,consent:true')+'\n'+chat['/brief.mjs']
};
export default connected(pages,manager);
