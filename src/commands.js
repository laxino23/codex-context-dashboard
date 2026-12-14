export function commands(thread, repo, language = 'zh-CN') {
  if (language === 'en') {
    const transfer = clean => [
      clean ? 'Start fresh with just the agreed plan, constraints and remaining work. Omit abandoned approaches.' :
        'Prepare a handoff covering the goal, completed work, decisions, constraints, changed files, verification, pitfalls, open questions and next steps.',
      'Exclude secrets and unrelated private information.',
      'Use the Codex App tools to verify the current source thread ID ' + thread + ', title and project. Stop if they do not match or cannot be verified.',
      'Use create_thread to create an empty local thread with the same title in the same project. If there is no project, keep it projectless and include relevant absolute paths. Do not fork. Send the handoff as the first message. Ask the successor to acknowledge, plan and begin the next step. Avoid simultaneous edits.',
      'Return the new link. Use read_thread to verify different IDs, the same title and the same project. Correct only the new title if necessary. Use wait_threads and read_thread to confirm the successor has acknowledged and started work.',
      clean ? 'Keep the original thread open.' :
        'Only after all checks pass, use set_thread_archived on source ' + thread + ' only. Never delete a thread. Creation alone is insufficient. On failure, timeout or uncertainty, keep the source open and report why.',
    ].join('\n');
    const git='Check the project root, Git status, staging area and diffs. Exclude secrets, dependencies, build output and unrelated changes. ';
    return {
      git:git+(repo?.git ? '' : 'If needed, update .gitignore, initialize main and make the first local commit. ')+
        'Commit only relevant changes and report the summary and hash. Do not push.',
      github:git+(repo?.github ?
        'Check the GitHub repository and branch, prepare commits, confirm the scope, then push and verify.' :
        'First confirm the GitHub owner, repository name and visibility. Initialize Git if necessary, update README and .gitignore, prepare commits, create or link the repository, then push and verify.')+
        ' Never overwrite an existing remote or force-push.',
      pinned:[
        ['HANDOFF','Hand off','Archive only after verified takeover',transfer(false)],
        ['CLEAN','Start fresh','Transfer the final plan and keep the original',transfer(true)],
        ['BTW','Side chat','Ask a separate question in this project'],
      ],
      groups:[
        ['Planning','gold',[
          ['PLAN','Plan first','Outline changes, risks and checks','List the changes, risks and acceptance criteria. Wait for my approval before editing any files.'],
          ['GRILL','Clarify the brief','Resolve ambiguity before planning','Ask one multiple-choice question at a time to clarify requirements, boundaries and trade-offs before proposing a plan.'],
          ['GOAL','Finish the goal','Work through all acceptance checks','Work toward the following goal until all acceptance criteria are met and verified. Report any blockers or permissions you need.\n','prefix'],
        ]],
        ['Quality checks','green',[
          ['VERIFY','Verify the work','Run tests and check for regressions','Verify the recent changes. Run relevant commands, tests and builds. Check requirements and regressions, show evidence and identify anything unverified.'],
          ['REVIEW','Review critically','Prioritize specific findings','Review the changes or proposal for defects, missing edge cases, security and performance risks, and unnecessary complexity. List findings by severity with locations and fixes.'],
          ['SYNC','Update project log','Record progress and next steps','Follow project conventions to update progress, verification and outstanding tasks. If the project uses plog, run plog check first, then update the section log and stamp.'],
        ]],
        ['Troubleshooting','orange',[
          ['DEBUG','Find the cause','Reproduce and inspect logs first','Pause edits. Reproduce the issue minimally, inspect actual errors, logs and runtime state, then identify the root cause before proposing a fix.'],
          ['ROLLBACK','Plan a rollback','Review scope before reverting','List the files and changes from this turn. Assess how to revert only those changes safely. Wait for my confirmation before restoring anything.'],
        ]],
        ['Quick actions','sky',[
          ['COPY','Copy last reply','Copy the latest complete answer'],
          ['CLEAR','Clear draft','Click again to confirm'],
          ['RETRY','Try another way','Use a simpler approach','Try a simpler, more direct approach and focus on solving the core problem.'],
        ]],
      ],
    };
  }
  const transfer = clean => [
    clean ? '请去噪开新执行，只提取最终方案、约束和待办，去掉试错过程。' :
      '请执行 Handoff。整理目标、已完成工作、关键决策与约束、文件路径和改动、验证结果、踩坑点、未决事项与下一步。不要传递密钥或无关隐私。',
    '先用 Codex App 工具核对当前源对话 ID ' + thread + '、标题和项目。若与当前对话不符或无法确认，请停止。',
    '调用 create_thread，在同一项目的本地环境新建同名空白对话（无项目则保持无项目并提供相关绝对路径）。不要 fork。将交接摘要作为首条消息，要求新对话先确认接手、列计划，再继续执行下一步。避免两个对话同时修改文件。',
    '返回新对话链接，用 read_thread 核实新旧 ID 不同、项目与标题一致。必要时只修正新标题。用 wait_threads 和 read_thread 等待并确认新对话已回复接手且已开始推进。',
    clean ? '保留原对话。' :
      '只有全部验证成功后，才调用 set_thread_archived 将源对话 ' + thread + ' 归档。只归档这个 ID，禁止删除。若新对话只创建成功、尚未接手，也不得归档。创建、验证或接手失败、超时或状态不明时，保留原对话并报告原因。',
  ].join('\n');
  const git = '请先核对当前项目根目录、Git 状态、暂存区和差异，排除密钥、依赖、构建产物及无关改动。';
  return {
    git:git+(repo?.git ? '只提交与本次任务相关的改动，给出本地提交摘要和哈希。' :
      '若尚无 Git，请完善 .gitignore，初始化 main 分支并完成首次本地提交。已有仓库则只整理并提交本次任务相关改动。')+'不要推送远程。',
    github:git+(repo?.github ? '请核对 GitHub 目标仓库和分支，整理提交，确认推送范围后推送并核实结果。' :
      '请先确认目标 GitHub 账号、仓库名和可见性。按需初始化 Git、补齐 README 和 .gitignore、整理提交，创建或关联 GitHub 仓库，完成首次推送并核实结果。')+'不要覆盖已有远程设置或强制推送。',
    pinned:[
      ['HANDOFF','Handoff 交接','确认接手后归档原对话',transfer(false)],
      ['CLEAN','去噪开新执行','仅交接定稿，保留原对话',transfer(true)],
      ['BTW','/btw 分支侧聊','在右侧独立问答'],
    ],
    groups:[
      ['推进与规划','gold',[
        ['PLAN','先出计划再动手','拆解改动点、风险与验收标准，确认后再执行','先不要改代码或文件，请按当前需求列出改动点、潜在风险与验收标准，等我确认后再动手。'],
        ['GRILL','反向追问对齐','先用选择题问清模糊需求与边界','先用选择题逐一追问，澄清需求、边界和取舍，再提出方案。'],
        ['GOAL','死磕到底模式','长任务持续推进，做完验完再停止','请持续推进以下目标，完成并验证全部验收项后再停止。遇到需要授权或无法解决的阻塞时请明确报告。\n','prefix'],
      ]],
      ['质检与收尾','green',[
        ['VERIFY','真实验收自查','实跑命令、测试和构建，核对回归','请对刚才的改动做完整验收，实际运行相关命令、测试和构建，逐项核对需求及回归，给出验证证据并指出未验证项。'],
        ['REVIEW','批判性复审','严审缺陷、遗漏与过度设计','请严格复审当前改动或方案，按严重程度列出具体缺陷、边界遗漏、安全与性能风险及过度设计，给出定位和改进建议。'],
        ['SYNC','同步项目日志','检查日志规范，更新进度与待办','按项目规范同步本轮进展、验证状态与待办。若项目使用 plog，请先执行 plog check，再更新分区日志和 stamp。'],
      ]],
      ['排障与止损','orange',[
        ['DEBUG','系统化查根因','先复现和定位，再给出修复方案','暂停修改，最小化复现问题，核对真实报错日志和运行状态，定位根因后再给出修复方案。'],
        ['ROLLBACK','安全回退止损','评估安全回退方案，确认后执行','请列出本轮修改的文件与变更摘要，评估只撤回本轮改动的安全方案，等我确认后再恢复。'],
      ]],
      ['快捷操作','sky',[
        ['COPY','复制最新回复','复制最后一条完整回答到剪贴板'],
        ['CLEAR','清空输入框','再次点击确认清空文字'],
        ['RETRY','换思路重答','换一个更简洁直接的思路','请换一个更简洁直接的思路重新给出方案，重点解决核心问题。'],
      ]],
    ],
  };
}
