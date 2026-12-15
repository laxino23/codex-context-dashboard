export function commands(thread, repo, language = 'zh-CN') {
  if (language === 'en') {
    const transfer = clean => [
      clean ? 'Start fresh with just the agreed plan, constraints and remaining work. Omit abandoned approaches.' :
        'Prepare a handoff covering the goal, completed work, decisions, constraints, changed files, verification, pitfalls, open questions and next steps.',
      'Exclude secrets and unrelated private information.',
      'Use the Codex App tools to verify the current source thread ID ' + thread + ', title and project. Stop if they do not match or cannot be verified.',
      'Use create_thread to create an empty local thread with the same title in the same project. If there is no project, leave the new chat outside any project and include relevant absolute paths. Do not fork. Send the handoff as the first message. Ask the successor to acknowledge, plan and begin the next step. Avoid simultaneous edits.',
      'Share the link to the new chat. Use read_thread to verify different IDs, the same title and the same project. If the titles differ, rename only the new chat. Use wait_threads and read_thread to confirm the successor has acknowledged and started work.',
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
        ['HANDOFF','Continue in a new chat','Archive this chat once work resumes',transfer(false)],
        ['CLEAN','Start fresh from the plan','Keep this chat and carry over the plan',transfer(true)],
        ['BTW','Open a side chat','Ask without this chat’s history'],
      ],
      groups:[
        ['Planning','gold',[
          ['PLAN','Make a plan first','Outline changes, risks and checks for approval','List the changes, risks and acceptance criteria. Wait for my approval before editing any files.'],
          ['GRILL','Clarify requirements','Ask one multiple-choice question at a time','Ask one multiple-choice question at a time to clarify requirements, boundaries and trade-offs before proposing a plan.'],
          ['GOAL','Complete and verify the goal','Run all checks and report any blockers','Work toward the following goal until all acceptance criteria are met and verified. Report any blockers or permissions you need.\n','prefix'],
        ]],
        ['Review and progress','green',[
          ['VERIFY','Verify changes','Run tests and builds, and check for regressions','Verify the recent changes. Run relevant commands, tests and builds. Check each requirement and look for regressions. Report the results and anything you could not verify.'],
          ['REVIEW','Review the plan or changes','Rank issues by severity and suggest fixes','Review the changes or proposal for defects, missing edge cases, security and performance risks, and unnecessary complexity. List findings by severity with locations and fixes.'],
          ['SYNC','Update the project log','Record progress, test results and next steps','Follow project conventions to update progress, verification and outstanding tasks. If the project uses plog, run plog check first, then update the section log and stamp.'],
        ]],
        ['Troubleshooting','orange',[
          ['DEBUG','Find the root cause','Reproduce the issue and check the logs first','Pause edits. Reproduce the issue in as few steps as possible, inspect actual errors, logs and runtime state, then identify the root cause before proposing a fix.'],
          ['ROLLBACK','Plan a rollback','Check what to undo and wait for approval','List the files and changes from this turn. Assess how to revert only those changes safely. Wait for my confirmation before restoring anything.'],
        ]],
        ['Chat actions','sky',[
          ['COPY','Copy the latest reply','Copy the last complete reply to the clipboard'],
          ['CLEAR','Clear the draft','Remove draft text after confirmation'],
          ['RETRY','Try a different approach','Ask for a simpler way to solve the problem','Try a simpler, more direct approach and focus on solving the core problem.'],
        ]],
      ],
    };
  }
  const transfer = clean => [
    clean ? '请在新对话中继续工作。交接时只保留已确认的方案、约束和待办事项，省略试错过程。' :
      '请把当前任务交接给新对话。整理任务目标、已完成的工作、关键决策与约束、文件路径和改动、验证结果、已知问题、待确认事项和下一步。',
    '交接内容不得包含密钥或无关的个人信息。先用 Codex 应用工具核对原对话 ID ' + thread + '、标题和项目。若与当前对话不符或无法确认，请停止。',
    '调用 create_thread，在同一项目的本地环境新建同名空白对话（无项目则保持无项目并提供相关绝对路径）。不要从原对话创建分支。将交接摘要作为首条消息，要求新对话先确认接手、列计划，再继续执行下一步。避免两个对话同时修改文件。',
    '返回新对话链接，用 read_thread 核实新旧 ID 不同、项目与标题一致。必要时只修改新对话的标题。用 wait_threads 和 read_thread 等待并确认新对话已回复接手且已开始推进。',
    clean ? '保留原对话。' :
      '只有全部验证成功后，才调用 set_thread_archived 将原对话 ' + thread + ' 归档。只归档这个 ID，禁止删除。若新对话只创建成功、尚未接手，也不得归档。创建、验证或接手失败、超时或状态不明时，保留原对话并报告原因。',
  ].join('\n');
  const git = '请先核对当前项目根目录、Git 状态、暂存区和差异，排除密钥、依赖、构建产物及无关改动。';
  return {
    git:git+(repo?.git ? '只提交与本次任务相关的改动，给出本地提交摘要和哈希。' :
      '若项目尚未使用 Git，请完善 .gitignore，初始化 main 分支并完成首次本地提交。已有仓库则只整理并提交本次任务相关改动。')+'不要推送到远程仓库。',
    github:git+(repo?.github ? '请核对 GitHub 目标仓库和分支，整理提交，确认推送范围后推送并核实结果。' :
      '请先确认目标 GitHub 账号、仓库名和可见性。按需初始化 Git、补齐 README 和 .gitignore、整理提交，创建或关联 GitHub 仓库，完成首次推送并核实结果。')+'不要覆盖已有远程设置或强制推送。',
    pinned:[
      ['HANDOFF','新对话交接','新对话开始工作后，归档原对话',transfer(false)],
      ['CLEAN','按计划另开对话','沿用方案和待办，保留原对话',transfer(true)],
      ['BTW','临时侧聊','在右侧提问，不带入主对话内容'],
    ],
    groups:[
      ['需求与计划','gold',[
        ['PLAN','先制定计划','列出改动、风险和验收标准，等我确认','先不要改代码或文件，请按当前需求列出改动点、潜在风险与验收标准，等我确认后再动手。'],
        ['GRILL','先问清需求','用选择题逐步明确范围和取舍','请每次只问我一道选择题，先明确需求、范围和取舍，再提出方案。'],
        ['GOAL','完成目标并验证','逐项检查结果，遇到阻碍时说明原因','请完成以下目标，逐项验证是否达到验收标准。如果需要授权或有无法解决的问题，请说明原因。\n','prefix'],
      ]],
      ['检查与记录','green',[
        ['VERIFY','验证改动','运行测试和构建，检查原有功能是否受影响','请运行与本次改动相关的检查、测试和构建，逐项核对需求，检查原有功能是否受影响。列出验证结果和未验证的部分。'],
        ['REVIEW','审查方案或改动','按严重程度列出问题和修改建议','请审查当前改动或方案，检查缺陷、遗漏的边界情况、安全与性能风险，以及不必要的复杂设计。按严重程度列出问题，说明具体位置并提出修改建议。'],
        ['SYNC','更新项目日志','记录进展、验证结果和待办事项','请按项目规范更新项目日志，记录本轮进展、验证结果和待办事项。若项目使用 plog，请先执行 plog check，再更新分区日志和 stamp。'],
      ]],
      ['排查与回退','orange',[
        ['DEBUG','查找故障原因','先复现问题并检查日志，再提出修复建议','请先暂停修改，用最少的步骤复现问题，检查报错信息、日志和运行状态。找出原因后再提出修复方案。'],
        ['ROLLBACK','制定回退方案','仅评估本轮改动，确认后再回退','请列出本轮修改的文件与变更摘要，评估只撤回本轮改动的安全方案，等我确认后再恢复。'],
      ]],
      ['对话操作','sky',[
        ['COPY','复制最新回复','将最后一条完整回复复制到剪贴板'],
        ['CLEAR','清空草稿','仅清除输入框中的文字，需要再次确认'],
        ['RETRY','换个思路回答','请用更简单直接的方法解决问题','请换一个更简洁直接的思路重新给出方案，重点解决核心问题。'],
      ]],
    ],
  };
}
