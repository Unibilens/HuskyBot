import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  MessageFlags,
  PermissionFlagsBits,
} from 'discord.js';
import { command } from '#bot/commands.ts';
import { ResetGuildStatistics } from '#bot/models/resetModel.ts';
import { actionrow, useConfirm } from '#bot/util/component.ts';
import { handleResetCommandsCooldown } from '#bot/util/cooldownUtil.ts';
import { requireUser } from '#bot/util/predicates.ts';
import { component } from '#bot/util/registry/component.ts';
import { emojiId } from '#const/config.ts';

type Table = 'textMessage' | 'voiceMinute' | 'vote' | 'invite' | 'bonus';

export default command({
  name: 'reset server statistics',
  async execute({ interaction, t }) {
    if (
      interaction.channel &&
      !interaction.member.permissionsIn(interaction.channel).has(PermissionFlagsBits.ManageGuild)
    ) {
      await interaction.reply({
        content: t('missing.manageServer'),
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    if ((await handleResetCommandsCooldown(t, interaction)).denied) return;

    const predicate = requireUser(interaction.user);

    const typesRow = actionrow([
      {
        type: ComponentType.StringSelect,
        customId: xpTypeselect.instanceId({ predicate }),
        options: [
          {
            label: t('reset.server.messages'),
            value: 'textMessage',
            emoji: { id: emojiId('message') },
          },
          {
            label: t('reset.server.voicetime'),
            value: 'voiceMinute',
            emoji: { id: emojiId('voice') },
          },
          {
            label: t('reset.server.votes'),
            value: 'vote',
            emoji: { id: emojiId('heart') },
          },
          {
            label: t('reset.server.invites'),
            value: 'invite',
            emoji: { id: emojiId('invite') },
          },
          {
            label: t('reset.server.bonus'),
            value: 'bonus',
            emoji: { id: emojiId('bonus') },
          },
        ] satisfies { value: Table; [k: string]: unknown }[],
        maxValues: 5,
        minValues: 1,
        placeholder: 'Select XP types to reset.',
      },
    ]);

    await interaction.reply({
      content: t('reset.server.type'),
      flags: MessageFlags.Ephemeral,
      components: [typesRow],
    });
  },
});

const xpTypeselect = component({
  type: ComponentType.StringSelect,
  async callback({ interaction, t }) {
    const predicate = requireUser(interaction.user);
    const values = interaction.values as Table[];

    const confirmRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(confirmButton.instanceId({ predicate, data: { tables: values } }))
        .setLabel(t('reset.server.reset'))
        .setEmoji(emojiId('yes'))
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId(denyButton.instanceId({ predicate }))
        .setLabel(t('reset.server.cancel'))
        .setEmoji(emojiId('no'))
        .setStyle(ButtonStyle.Secondary),
    );

    const prettify = (key: Table): string => t(`reset.server.table.${key}`);

    const explanation = values.includes('bonus')
      ? values.length > 1
        ? t('reset.server.explainBonus')
        : t('reset.server.explainBonusAndStats')
      : t('reset.server.explainStats');

    await interaction.reply({
      content: t('reset.server.confirmationStats', {
        values: values.map((v) => prettify(v)),
        explanation,
      }),
      flags: MessageFlags.Ephemeral,
      components: [confirmRow],
    });
  },
});

const { confirmButton, denyButton } = useConfirm<{ tables: Table[] }>({
  async confirmFn({ interaction, data, t }) {
    const job = new ResetGuildStatistics(interaction.guild, data.tables);

    await interaction.update({ content: t('reset.preparing'), components: [] });

    await job.plan();
    await job.logStatus(interaction);

    await job.runUntilComplete({
      onPause: async () => await job.logStatus(interaction),
      globalBufferTime: 100,
      jobBufferTime: 2000,
    });
    await job.logStatus(interaction);
  },
  async denyFn({ interaction, t }) {
    await interaction.update({ components: [], content: t('reset.cancelled') });
  },
});
