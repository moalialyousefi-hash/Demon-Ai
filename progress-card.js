const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
} = require('discord.js');

function buildProgressCard({ title, platform, method, percent, status, cancelId = 'cancel_task_btn' }) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const filledBlocks = Math.round(clamped / 10);
  const bar = '🟩'.repeat(filledBlocks) + '▪️'.repeat(10 - filledBlocks);

  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`## ${title}`)
    )
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(cancelId)
          .setLabel('Cancel')
          .setStyle(ButtonStyle.Secondary)
      )
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `> • **Platform:** ${platform}\n` +
        `> • **Method:** ${method}`
      )
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `**Progress: ${clamped}%**\n` +
        `${bar}\n` +
        `> • **Status:** ${status}`
      )
    );

  return {
    flags: MessageFlags.IsComponentsV2,
    components: [container],
  };
}

module.exports = { buildProgressCard };
